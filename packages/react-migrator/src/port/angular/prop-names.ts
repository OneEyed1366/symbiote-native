// The members of a props type, followed through the package's own declarations: each is an input
import type {
  Statement,
  TSInterfaceDeclaration,
  TSType,
  TSTypeAliasDeclaration,
  TSTypeElement,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { optionalPropType, printCode } from '../codegen.ts';
import { propsTypeOf, type IProps } from '../vue-sfc/component.ts';
import { readsPageData } from '../solid/child-data.ts';
import { restChildReads } from '../vue-sfc/slot-reads.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { refuse } from '../ledger.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';
import { baseInputNames, responderInputNames } from './base-inputs.ts';
import { FRAMEWORK_MEMBERS } from '../vue-sfc/statements.ts';

// The `react-native` type whose members `SymbioteElement` already declares as inputs
const ELEMENT_PROPS = 'ViewProps';
const RESPONDER_PROPS = 'GestureResponderHandlers';

export type ITypeSource = {
  file: string;
  readFile: IReadFile;
  open?: readonly string[];
};

type ITypeDeclaration = TSInterfaceDeclaration | TSTypeAliasDeclaration;

export type IPropMember = { name: string; isRequired: boolean };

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
): ITypeDeclaration | null {
  for (const statement of body) {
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

function importedMembers(name: string, source: ITypeSource): IPropMember[] {
  const imports = source
    .readFile(source.file)
    .program.body.filter(each => t.isImportDeclaration(each));
  for (const declaration of imports) {
    const specifier = declaration.specifiers.find(
      each => each.local.name === name,
    );
    if (specifier === undefined) continue;
    const imported = importedNameOf(specifier);
    // Flow's react-native imports `ViewProps` from a file of its own, which is the same type
    const module = declaration.source.value;
    const isNative =
      module === REACT_NATIVE_MODULE ||
      module.startsWith(`${REACT_NATIVE_MODULE}/`);
    if (isNative && imported === ELEMENT_PROPS) return [];
    if (isNative && imported === RESPONDER_PROPS) {
      return responderInputNames().map(handler => ({
        name: handler,
        isRequired: false,
      }));
    }
    const target = resolveModule(source.file, declaration.source.value);
    return target === null
      ? unlisted(`props base ${name}`)
      : namedMembers(imported, { ...source, file: target });
  }
  return unlisted(`props base ${name}`);
}

function namedMembers(name: string, source: ITypeSource): IPropMember[] {
  const declaration = declarationNamed(
    source.readFile(source.file).program.body,
    name,
  );
  if (declaration === null) return importedMembers(name, source);
  if (t.isTSTypeAliasDeclaration(declaration))
    return typeMemberNames(declaration.typeAnnotation, source);
  const inherited = (declaration.extends ?? []).flatMap(base => {
    const isPlain = t.isIdentifier(base.expression) && !base.typeParameters;
    return isPlain && t.isIdentifier(base.expression)
      ? namedMembers(base.expression.name, source)
      : unlisted(`interface ${name}`);
  });
  return [...inherited, ...declaration.body.body.map(memberOf)];
}

// TypeScript's wrappers that keep every member name, and what each does to a member
const MEMBER_WRAPPERS = new Map<string, (member: IPropMember) => IPropMember>([
  ['Readonly', member => member],
  ['Partial', member => ({ ...member, isRequired: false })],
  ['Required', member => ({ ...member, isRequired: true })],
]);

// `Omit` drops the members its keys name and `Pick` keeps only those
const KEY_FILTERS = new Map<string, (isNamed: boolean) => boolean>([
  ['Omit', isNamed => !isNamed],
  ['Pick', isNamed => isNamed],
]);

// The names a key type stands for: literals, unions of them, and the keys of an object type
function keyNames(type: TSType): string[] | null {
  if (t.isTSLiteralType(type))
    return t.isStringLiteral(type.literal) ? [type.literal.value] : null;
  const operand =
    t.isTSTypeOperator(type) && type.operator === 'keyof'
      ? type.typeAnnotation
      : null;
  if (t.isTSTypeLiteral(operand))
    return operand.members.map(member => memberOf(member).name);
  if (!t.isTSUnionType(type)) return null;
  const names: string[] = [];
  for (const each of type.types) {
    const inner = keyNames(each);
    if (inner === null) return null;
    names.push(...inner);
  }
  return names;
}

// The members of `Readonly<X>`, `Omit<X, K>` and the like, or null for any other type
function wrappedMembers(
  type: TSType,
  source: ITypeSource,
): IPropMember[] | null {
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return null;
  const { name } = type.typeName;
  const [wrapped, keys] = type.typeParameters?.params ?? [];
  if (wrapped === undefined) return null;
  const wrapper = MEMBER_WRAPPERS.get(name);
  if (wrapper) return typeMemberNames(wrapped, source).map(wrapper);
  const keep = KEY_FILTERS.get(name);
  if (keep === undefined) return null;
  const names = keys === undefined ? null : keyNames(keys);
  if (names === null) return unlisted(`props type ${printCode(type)}`);
  return typeMemberNames(wrapped, source).filter(member =>
    keep(names.includes(member.name)),
  );
}

function typeMemberNames(type: TSType, source: ITypeSource): IPropMember[] {
  if (t.isTSTypeLiteral(type)) return type.members.map(memberOf);
  if (t.isTSIntersectionType(type))
    return type.types.flatMap(each => typeMemberNames(each, source));
  const wrapped = wrappedMembers(type, source);
  if (wrapped !== null) return wrapped;
  const isPlainName =
    t.isTSTypeReference(type) &&
    !type.typeParameters &&
    t.isIdentifier(type.typeName);
  if (isPlainName && t.isIdentifier(type.typeName)) {
    return source.open?.includes(type.typeName.name)
      ? []
      : namedMembers(type.typeName.name, source);
  }
  return unlisted(`props type ${printCode(type)}`);
}

// The inputs a class declares itself: a view's base takes its own, typed as the adapter wants them
export const declaredInputs = (
  inputs: IPropMember[],
  hasView: boolean,
): IPropMember[] =>
  hasView ? inputs.filter(({ name }) => !baseInputNames().has(name)) : inputs;

export function componentInputs(input: ITsxComponentInput, props: IProps) {
  const { fn, rules } = input;
  const empty = fn.node.params.length === 0 ? t.tsTypeLiteral([]) : undefined;
  const type =
    propsTypeOf(fn)?.typeAnnotation ??
    empty ??
    refuse('no props type to list the inputs from');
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
export function inputsOf(type: TSType, source: ITypeSource): IPropMember[] {
  const members = new Map<string, boolean>();
  for (const { name, isRequired } of typeMemberNames(type, source)) {
    if (!FRAMEWORK_MEMBERS.has(name))
      members.set(name, isRequired || members.get(name) === true);
  }
  return [...members].map(([name, isRequired]) => ({ name, isRequired }));
}
