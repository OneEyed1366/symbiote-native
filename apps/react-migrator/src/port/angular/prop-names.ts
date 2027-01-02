// The members of a props type, followed through the package's own declarations: each is an input
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Function as IFunction,
  Statement,
  TSConditionalType,
  TSInterfaceDeclaration,
  TSType,
  TSTypeAliasDeclaration,
  TSTypeElement,
  TSTypeParameterDeclaration,
  TSTypeReference,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  resolveModule,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { optionalPropType, printCode } from '../codegen.ts';
import { hostComponentInferMembers } from './prop-names-host.ts';
import {
  fcDeclaratorRef,
  propsTypeOf,
  type IProps,
} from '../vue-sfc/component.ts';
import { readsPageData } from '../solid/child-data.ts';
import { restChildReads } from '../vue-sfc/slot-reads.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { refuse } from '../ledger.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';
import { baseInputNames, responderInputNames } from './base-inputs.ts';
import { nativePropNames } from './prop-names-native.ts';
import {
  componentPropsMembers,
  findImportTarget,
  findReExport,
} from './prop-names-typeof.ts';
import {
  conditionalMembers,
  mappedMembers,
  matchesTypeName,
  wrappedMembers,
  type IPropMember,
  type IPropTypeOps,
} from './prop-names-mapped.ts';
import {
  resolveOwnPackageEntry,
  resolvePackageTypesEntry,
} from './prop-names-self.ts';
import { FRAMEWORK_MEMBERS } from '../vue-sfc/statements.ts';

export type { IPropMember };

// `react-native` types whose members `SymbioteElement` already declares as inputs
const ELEMENT_PROPS = 'ViewProps';
const ACCESSIBILITY_PROPS = 'AccessibilityProps';
const RESPONDER_PROPS = 'GestureResponderHandlers';

export type ITypeSource = {
  file: string;
  readFile: IReadFile;
  open?: readonly string[];
  siblings?: Readonly<Record<string, string>>;
};

type IBoundType = { type: TSType; source: IWalkSource };
type IWalkSource = ITypeSource & {
  typeArgs?: ReadonlyMap<string, IBoundType>;
  commonUnion?: boolean;
};

type ITypeDeclaration = TSInterfaceDeclaration | TSTypeAliasDeclaration;

type IResolvedType =
  | { kind: 'decl'; declaration: ITypeDeclaration; source: IWalkSource }
  | { kind: 'native'; members: IPropMember[] };

// A member the walk missed would get no input, and a static attribute for it would vanish
const unlisted = (what: string): never =>
  refuse(`${what} has members no input can be listed for`);

function memberOf(member: TSTypeElement): IPropMember {
  if (!t.isTSPropertySignature(member) && !t.isTSMethodSignature(member)) {
    return unlisted('a props signature without a name');
  }
  const { key } = member;
  const isRequired = !member.optional;
  if (t.isIdentifier(key)) return { name: key.name, isRequired };
  return t.isStringLiteral(key)
    ? { name: key.value, isRequired }
    : unlisted('a computed props member');
}

function declarationNamed(
  body: Statement[],
  name: string,
  exportedOnly: boolean,
): ITypeDeclaration | null {
  for (const statement of body) {
    if (exportedOnly && !t.isExportNamedDeclaration(statement)) continue;
    const declaration = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    const isType =
      t.isTSInterfaceDeclaration(declaration) ||
      t.isTSTypeAliasDeclaration(declaration);
    if (isType && declaration.id.name === name) return declaration;
  }
  return null;
}

function nativeModuleMembers(
  module: string,
  imported: string,
): IPropMember[] | null {
  if (module === 'react-native-nitro-modules' && imported === 'HybridViewProps')
    return [];
  // Flow's react-native imports `ViewProps` from a file of its own, which is the same type
  const isNative =
    module === REACT_NATIVE_MODULE ||
    module.startsWith(`${REACT_NATIVE_MODULE}/`);
  if (!isNative) return null;
  if (imported === ELEMENT_PROPS || imported === ACCESSIBILITY_PROPS) return [];
  if (imported === RESPONDER_PROPS) {
    return responderInputNames().map(handler => ({
      name: handler,
      isRequired: false,
    }));
  }
  return nativePropNames(imported);
}

function followModuleExport(
  module: string,
  imported: string,
  source: IWalkSource,
  visited: Set<string>,
): IResolvedType | null {
  const native = nativeModuleMembers(module, imported);
  if (native !== null) return { kind: 'native', members: native };
  const target =
    resolveModule(source.file, module) ??
    resolveOwnPackageEntry(source.file, module) ??
    resolvePackageTypesEntry(source.file, module);
  if (target === null) {
    return source.siblings?.[module] === undefined
      ? null
      : { kind: 'native', members: [] };
  }
  return resolveNamedType(
    imported,
    { ...source, file: target, typeArgs: undefined },
    visited,
    true,
  );
}

function resolveReExport(
  body: Statement[],
  name: string,
  source: IWalkSource,
  visited: Set<string>,
): IResolvedType | null {
  const reExport = findReExport(body, name);
  if (reExport === null) return null;
  return reExport.module
    ? followModuleExport(reExport.module, reExport.localName, source, visited)
    : resolveNamedType(reExport.localName, source, visited, false);
}

function resolveExportAll(
  body: Statement[],
  name: string,
  source: IWalkSource,
  visited: Set<string>,
): IResolvedType | null {
  for (const statement of body) {
    if (!t.isExportAllDeclaration(statement)) continue;
    const target = resolveModule(source.file, statement.source.value);
    if (target === null) continue;
    const found = resolveNamedType(
      name,
      { ...source, file: target, typeArgs: undefined },
      visited,
      true,
    );
    if (found !== null) return found;
  }
  return null;
}

function resolveNamedType(
  name: string,
  source: IWalkSource,
  visited: Set<string>,
  exportedOnly: boolean,
): IResolvedType | null {
  const key = `${source.file}\0${name}\0${exportedOnly}`;
  if (visited.has(key)) return null;
  visited.add(key);

  const body = source.readFile(source.file).program.body;
  const declaration = declarationNamed(body, name, exportedOnly);
  if (declaration !== null) {
    return {
      kind: 'decl',
      declaration,
      source: { ...source, typeArgs: undefined },
    };
  }
  const reExported = resolveReExport(body, name, source, visited);
  if (reExported !== null) return reExported;
  if (exportedOnly) return resolveExportAll(body, name, source, visited);
  const imported = findImportTarget(body, name);
  return imported === null
    ? null
    : followModuleExport(imported.module, imported.imported, source, visited);
}

function bindTypeArgs(
  typeParameters: TSTypeParameterDeclaration | null | undefined,
  args: readonly TSType[],
  callerSource: IWalkSource,
  declSource: IWalkSource,
): ReadonlyMap<string, IBoundType> | undefined {
  const params = typeParameters?.params;
  if (!params || params.length === 0) return undefined;
  const bound = new Map<string, IBoundType>();
  for (let i = 0; i < params.length; i++) {
    const param = params[i];
    if (!param) continue;
    const arg = args[i];
    if (arg !== undefined) {
      bound.set(param.name, { type: arg, source: callerSource });
    } else if (param.default) {
      bound.set(param.name, { type: param.default, source: declSource });
    }
  }
  return bound;
}

function namedMembers(
  type: TSTypeReference,
  source: IWalkSource,
): IPropMember[] {
  if (!t.isIdentifier(type.typeName))
    return unlisted(`props type ${printCode(type)}`);
  const { name } = type.typeName;
  const args = type.typeParameters?.params ?? [];
  if (args.length === 0) {
    const bound = source.typeArgs?.get(name);
    if (bound !== undefined) return typeMemberNames(bound.type, bound.source);
    if (source.open?.includes(name)) return [];
  }
  const resolved = resolveNamedType(name, source, new Set(), false);
  if (resolved === null) return unlisted(`props base ${name}`);
  if (resolved.kind === 'native') return resolved.members;

  const { declaration, source: declSource } = resolved;
  const typeArgs = bindTypeArgs(
    declaration.typeParameters,
    args,
    source,
    declSource,
  );
  const nextSource: IWalkSource = { ...declSource, typeArgs };

  if (t.isTSTypeAliasDeclaration(declaration)) {
    return typeMemberNames(declaration.typeAnnotation, nextSource);
  }
  const inherited = (declaration.extends ?? []).flatMap(base =>
    typeMemberNames(
      t.tsTypeReference(base.expression, base.typeParameters),
      nextSource,
    ),
  );
  return [...inherited, ...declaration.body.body.map(memberOf)];
}

const typeOps: IPropTypeOps<IWalkSource> = {
  membersOf: typeMemberNames,
  boundOf: (name, source) => source.typeArgs?.get(name),
  isOpen: (name, source) => Boolean(source.open?.includes(name)),
  resolveType: (name, args, source) => {
    const resolved = resolveNamedType(name, source, new Set(), false);
    if (resolved === null) return null;
    if ('members' in resolved) return { isNative: true };
    const typeArgs = bindTypeArgs(
      resolved.declaration.typeParameters,
      args,
      source,
      resolved.source,
    );
    return {
      isNative: false,
      key: `${resolved.source.file}\0${resolved.declaration.id.name}`,
      declaration: resolved.declaration,
      source: { ...resolved.source, typeArgs },
    };
  },
  unlisted,
};

function unionMembers(types: TSType[], source: IWalkSource): IPropMember[] {
  const branches = types.map(branch => {
    const map = new Map<string, boolean>();
    for (const { name, isRequired } of typeMemberNames(branch, source)) {
      map.set(name, isRequired || map.get(name) === true);
    }
    return map;
  });
  const names = new Set(branches.flatMap(branch => [...branch.keys()]));
  return [...names].flatMap(name =>
    source.commonUnion && !branches.every(branch => branch.has(name))
      ? []
      : [
          {
            name,
            isRequired: branches.every(branch => branch.get(name) === true),
          },
        ],
  );
}

function localClassDecl(
  body: readonly Statement[],
  name: string,
): ClassDeclaration | null {
  for (const statement of body) {
    if (name === DEFAULT_EXPORT && t.isExportDefaultDeclaration(statement)) {
      const exported = statement.declaration;
      if (t.isClassDeclaration(exported)) return exported;
      return t.isIdentifier(exported)
        ? localClassDecl(body, exported.name)
        : null;
    }
    const decl = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (t.isClassDeclaration(decl) && decl.id?.name === name) return decl;
  }
  return null;
}

function classSuperProps(
  cls: ClassDeclaration,
  file: string,
  source: IWalkSource,
): { type: TSType; source: IWalkSource } | null {
  const props = cls.superTypeParameters?.params[0];
  if (!props || !t.isTSType(props)) return null;
  const classSource: IWalkSource = { ...source, file, typeArgs: undefined };
  const bound = new Map<string, IBoundType>();
  const params = t.isTSTypeParameterDeclaration(cls.typeParameters)
    ? cls.typeParameters.params
    : [];
  for (const param of params) {
    const value = param.constraint ?? param.default;
    if (value) bound.set(param.name, { type: value, source: classSource });
  }
  return { type: props, source: { ...classSource, typeArgs: bound } };
}

type IClassLookup = {
  file: string;
  source: IWalkSource;
  seen: ReadonlySet<string>;
};

function followImportedClass(
  { file, source, seen }: IClassLookup,
  localName: string,
  module: string | null,
): { type: TSType; source: IWalkSource } | null {
  const targetFile = module ? resolveModule(file, module) : file;
  return targetFile
    ? findClassSuperProps({ file: targetFile, source, seen }, localName)
    : null;
}

// Kept apart from import chasing so the local class branch stays readable
function findClassSuperProps(
  { file, source, seen }: IClassLookup,
  name: string,
): { type: TSType; source: IWalkSource } | null {
  const key = `${file}\0${name}`;
  if (seen.has(key)) return null;
  const body = source.readFile(file).program.body;
  const cls = localClassDecl(body, name);
  if (cls) return classSuperProps(cls, file, source);
  const next = { file, source, seen: new Set(seen).add(key) };
  const reExport = findReExport(body, name);
  if (reExport)
    return followImportedClass(next, reExport.localName, reExport.module);
  const imported = findImportTarget(body, name);
  return imported
    ? followImportedClass(next, imported.imported, imported.module)
    : null;
}

// `ComponentProps<typeof X>` where `X` is a class takes the props of its `Component<P, S>` base
function classComponentPropsMembers(
  ref: TSTypeReference,
  source: IWalkSource,
): IPropMember[] | null {
  if (!matchesTypeName(ref.typeName, 'ComponentProps')) return null;
  const [arg] = ref.typeParameters?.params ?? [];
  if (!t.isTSTypeQuery(arg) || !t.isIdentifier(arg.exprName)) return null;
  const found = findClassSuperProps(
    { file: source.file, source, seen: new Set() },
    arg.exprName.name,
  );
  return found ? typeMemberNames(found.type, found.source) : null;
}

// `typeof X extends abstract new (...) => any ? ... : ...` over a class `X` takes its super props
function ctorPropsMembers(
  type: TSConditionalType,
  source: IWalkSource,
): IPropMember[] | null {
  if (!t.isTSConstructorType(type.extendsType)) return null;
  if (!t.isTSTypeQuery(type.checkType)) return null;
  const ref = t.tsTypeReference(
    t.identifier('ComponentProps'),
    t.tsTypeParameterInstantiation([type.checkType]),
  );
  return (
    classComponentPropsMembers(ref, source) ??
    componentPropsMembers(ref, source, {
      membersOf: typeMemberNames,
      bindTypeArgs,
      unlisted,
    })
  );
}

function typeMemberNames(type: TSType, source: IWalkSource): IPropMember[] {
  if (t.isTSParenthesizedType(type))
    return typeMemberNames(type.typeAnnotation, source);
  if (t.isTSTypeLiteral(type)) return type.members.map(memberOf);
  if (t.isTSMappedType(type)) return mappedMembers(type, source, typeOps);
  if (t.isTSConditionalType(type)) {
    return (
      hostComponentInferMembers(type, source, typeMemberNames) ??
      ctorPropsMembers(type, source) ??
      conditionalMembers(type, source, typeOps)
    );
  }
  if (t.isTSIntersectionType(type))
    return type.types.flatMap(each => typeMemberNames(each, source));
  if (t.isTSUnionType(type)) return unionMembers(type.types, source);
  const wrapped = wrappedMembers(type, source, typeOps);
  if (wrapped !== null) return wrapped;
  if (t.isTSTypeReference(type)) {
    const fromClass = classComponentPropsMembers(type, source);
    if (fromClass !== null) return fromClass;
    const fromValue = componentPropsMembers(type, source, {
      membersOf: typeMemberNames,
      bindTypeArgs,
      unlisted,
    });
    if (fromValue !== null) return fromValue;
    return namedMembers(type, source);
  }
  return unlisted(`props type ${printCode(type)}`);
}

// The inputs a class declares itself: a view's base takes its own, typed as the adapter wants them
export const declaredInputs = (
  inputs: IPropMember[],
  hasView: boolean,
): IPropMember[] =>
  hasView ? inputs.filter(({ name }) => !baseInputNames().has(name)) : inputs;

function propsTypeForInputs(fn: NodePath<IFunction>): TSType {
  const declared = propsTypeOf(fn);
  if (declared !== null) return declared.typeAnnotation;
  if (fcDeclaratorRef(fn) !== null) return t.tsTypeLiteral([]);
  if (fn.node.params.length === 0) return t.tsTypeLiteral([]);
  if (fn.node.extra?.fromReactClass) return t.tsAnyKeyword();
  return refuse('no props type to list the inputs from');
}

export function componentInputs(input: ITsxComponentInput, props: IProps) {
  const { fn, rules } = input;
  const type = propsTypeForInputs(fn);
  const inputs = t.isTSAnyKeyword(type)
    ? props.names.map(name => ({ name, isRequired: false }))
    : inputsOf(type, input);
  const local = props.childrenName;
  const reads = local && fn.scope.getBinding(local)?.referencePaths;
  if (
    local &&
    reads &&
    reads.some(ref => ref.parentPath && readsPageData(ref.parentPath, input))
  ) {
    props.kept.push(
      t.objectProperty(t.identifier('children'), t.identifier(local)),
    );
    props.childrenName = null;
    inputs.push({ name: 'children', isRequired: false });
    return { propsType: type, inputs };
  }
  if (restChildReads(fn, props).length === 0)
    return { propsType: type, inputs };
  const child = rules.reactivity.childType ?? rules.reactivity.elementType;
  const propsType = t.tsIntersectionType([
    type,
    optionalPropType('children', child()),
  ]);
  inputs.push({ name: 'children', isRequired: false });
  return { propsType, inputs };
}

// `children` и `ref` по умолчанию передаются через шаблон
export function inputsOf(
  type: TSType,
  source: ITypeSource,
  options?: { commonUnion?: boolean },
): IPropMember[] {
  const members = new Map<string, boolean>();
  for (const { name, isRequired } of typeMemberNames(type, {
    ...source,
    ...options,
  })) {
    if (!FRAMEWORK_MEMBERS.has(name))
      members.set(name, isRequired || members.get(name) === true);
  }
  return [...members].map(([name, isRequired]) => ({ name, isRequired }));
}
