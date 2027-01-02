import type { NodePath } from '@babel/traverse';
import type {
  Program,
  TSType,
  TSTypeReference,
  TSUnionType,
} from '@babel/types';
import { PORT_RUNTIME } from './vue-sfc/runtime-names.ts';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../source-graph.ts';
import { importedType } from './codegen.ts';
import {
  isFindNodeHandleParam,
  isNativeElementComponentRef,
} from './native-element-ref.ts';
import { isNativeImport } from './native-value-imports.ts';
import { importOf, nativeSpecOf, variableInitializer } from './native-views.ts';
import { importedTypeName, isLocalTypeReference } from './open-types.ts';
import {
  REACT_API,
  REACT_MODULE,
  reactBindingsWithNamespace,
  reactCallName,
  reactImportOf,
  reactTypeName,
  unwrapCasts,
  type IReactBindings,
} from './react-shapes.ts';
import { drawnName } from './react-type-names.ts';
import { refersToNativeText } from './text-refs.ts';
import { VIEW_NAME_QUERY } from './vue-sfc/chosen-views.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/package-state.ts';

const REF_OBJECT = 'RefObject';
const CREATE_REF = 'createRef';
const SPEC_SOURCE = /NativeComponent(\.[jt]sx?)?$/;
const REF_TYPES = ['ElementRef', 'ComponentRef'] as const;
const HOST_REF_TYPES: ReadonlySet<string> = new Set<(typeof REF_TYPES)[number]>(
  REF_TYPES,
);
const TEXT_TYPES = ['Ref', 'RefAttributes'] as const;
const TEXT_REF_TYPES: ReadonlySet<string> = new Set<
  (typeof TEXT_TYPES)[number]
>(TEXT_TYPES);

export const hostNodeType = (adapter: string): TSType =>
  importedType(adapter, 'IHostInstance');

function isNativeSpecValue(program: Program, name: string): boolean {
  const seen = new Set<string>();
  let local = name;
  while (!seen.has(local)) {
    if (SPEC_SOURCE.test(importOf(program.body, local)?.source.value ?? ''))
      return true;
    seen.add(local);
    const init = variableInitializer(program.body, local, { constOnly: true });
    const original = init && unwrapCasts(init);
    if (!t.isIdentifier(original)) return false;
    local = original.name;
  }
  return false;
}

export function isHostArgument(type: TSType, program: Program): boolean {
  if (t.isTSUnionType(type))
    return type.types.every(each => isHostArgument(each, program));
  if (t.isTSTypeQuery(type)) {
    const view = t.isIdentifier(type.exprName) ? type.exprName.name : '';
    return isNativeSpecValue(program, view);
  }
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName))
    return false;
  const { name } = type.typeName;
  if (name === 'HostComponent') return true;
  const alias = program.body
    .map(each => (t.isExportNamedDeclaration(each) ? each.declaration : each))
    .find(each => t.isTSTypeAliasDeclaration(each) && each.id.name === name);
  return (
    t.isTSTypeAliasDeclaration(alias) &&
    isHostArgument(alias.typeAnnotation, program)
  );
}

// Resolve refs separately since only spec overrides turn into view names
export function isHostRef(
  path: NodePath<TSTypeReference>,
  program: Program,
  react: IReactBindings,
  locals?: ReadonlySet<string>,
): boolean {
  const { typeName, typeParameters } = path.node;
  const name =
    importedTypeName(path, REACT_MODULE) ?? reactTypeName(path.node, react);
  const [argument] = typeParameters?.params ?? [];
  if (!argument) return false;
  const bare = t.isTSQualifiedName(typeName) ? typeName.right : typeName;
  if (!HOST_REF_TYPES.has(name ?? ''))
    return (
      !locals &&
      HOST_REF_TYPES.has(bare.name) &&
      isHostArgument(argument, program)
    );
  return isRefTarget(path, argument, program, locals);
}

function isImportedHostType(
  type: TSType,
  file: string,
  state: IPackageState,
  seen = new Set<string>(),
): boolean {
  if (t.isTSUnionType(type)) {
    const members = type.types.filter(each => !t.isTSNullKeyword(each));
    return (
      members.length > 0 &&
      members.every(each =>
        isImportedHostType(each, file, state, new Set(seen)),
      )
    );
  }
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName))
    return false;
  const name = type.typeName.name;
  const key = `${file}:${name}`;
  if (seen.has(key)) return false;
  seen.add(key);
  const body = state.readFile(file).program.body;
  const imp = importOf(body, name);
  if (imp) {
    const spec = imp.specifiers.find(each => each.local.name === name);
    if (!spec) return false;
    if (imp.source.value === REACT_NATIVE_MODULE) {
      const imported = importedNameOf(spec);
      return imported === 'HostComponent' || imported === 'View';
    }
    const target = resolveModule(file, imp.source.value);
    if (!target) return false;
    return isImportedHostType(
      t.tsTypeReference(t.identifier(importedNameOf(spec))),
      target,
      state,
      seen,
    );
  }
  const alias = body
    .map(each => (t.isExportNamedDeclaration(each) ? each.declaration : each))
    .find(each => t.isTSTypeAliasDeclaration(each) && each.id.name === name);
  return (
    t.isTSTypeAliasDeclaration(alias) &&
    isImportedHostType(alias.typeAnnotation, file, state, seen)
  );
}

export function retypeImportedHostRefs(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  const react = reactBindingsWithNamespace(program);
  const specLocals = (local: string) =>
    nativeSpecOf(file, local, state.readFile) ? new Set([local]) : undefined;
  program.traverse({
    CallExpression(path) {
      if (reactCallName(path.node, react) !== CREATE_REF) return;
      const params = path.node.typeParameters;
      const arg = params?.params[0];
      if (params && arg && isImportedHostType(arg, file, state))
        params.params[0] = hostNodeType(state.adapterModule);
    },
    TSIndexedAccessType(path) {
      const { objectType, indexType } = path.node;
      if (
        !t.isTSTypeReference(objectType) ||
        drawnName(objectType, react, path) !== REF_OBJECT
      )
        return;
      if (
        !t.isTSLiteralType(indexType) ||
        !t.isStringLiteral(indexType.literal, { value: 'current' })
      )
        return;
      const target = objectType.typeParameters?.params[0];
      if (!target || !isImportedHostType(target, file, state)) return;
      path.replaceWith(
        t.tsUnionType([hostNodeType(state.adapterModule), t.tsNullKeyword()]),
      );
    },
    TSIntersectionType(path) {
      if (
        isNativeElementComponentRef(path, {
          program: program.node,
          react,
          localsFor: specLocals,
          isTarget: isRefTarget,
        })
      )
        path.replaceWith(hostNodeType(state.adapterModule));
    },
    TSTypeReference(path) {
      const name = drawnName(path.node, react, path);
      if (!HOST_REF_TYPES.has(name)) return;
      const [query] = path.node.typeParameters?.params ?? [];
      if (!t.isTSTypeQuery(query) || !t.isIdentifier(query.exprName)) return;
      const local = query.exprName.name;
      if (path.scope.getBinding(local)?.scope !== program.scope) return;
      const spec = nativeSpecOf(file, local, state.readFile);
      const locals = spec ? new Set([local]) : undefined;
      if (isHostRef(path, program.node, react, locals))
        path.replaceWith(hostNodeType(state.adapterModule));
    },
  });
  program.traverse({
    TSTypeReference(path) {
      const name = drawnName(path.node, react, path);
      if (name !== REF_OBJECT && name !== 'MutableRefObject') return;
      const params = path.node.typeParameters;
      const arg = params?.params[0];
      if (!params || !arg || !isImportedHostType(arg, file, state)) return;
      const nullable =
        t.isTSUnionType(arg) && arg.types.some(t.isTSNullKeyword);
      params.params[0] = nullable
        ? t.tsUnionType([hostNodeType(state.adapterModule), t.tsNullKeyword()])
        : hostNodeType(state.adapterModule);
    },
  });
}

function isRefTarget(
  path: NodePath<TSTypeReference>,
  argument: TSType,
  program: Program,
  locals?: ReadonlySet<string>,
): boolean {
  if (t.isTSTypeQuery(argument) && t.isIdentifier(argument.exprName)) {
    const local = argument.exprName.name;
    if (path.scope.getBinding(local)?.scope !== path.scope.getProgramParent())
      return false;
    if (locals?.has(local)) return true;
    if (
      isNativeImport(path.scope, local, 'View') ||
      isNativeImport(path.scope, local, 'Text')
    )
      return true;
  }
  return isHostArgument(argument, program);
}

function acceptsTextRef(owner: NodePath, react: IReactBindings): boolean {
  if (owner.isTSTypeReference())
    return TEXT_REF_TYPES.has(importedTypeName(owner, REACT_MODULE) ?? '');
  if (
    !owner.isCallExpression() ||
    reactCallName(owner.node, react) !== REACT_API.forwardRef
  )
    return false;
  const { callee } = owner.node;
  const local = t.isMemberExpression(callee) ? callee.object : callee;
  return (
    t.isIdentifier(local) &&
    reactImportOf(owner, local.name, react) !== undefined
  );
}

function acceptsComponent(site: NodePath<TSType>): boolean {
  if (!site.isTSTypeReference() || site.node.typeParameters) return false;
  if (importedTypeName(site, REACT_MODULE) === 'Component') return true;
  const { typeName } = site.node;
  return (
    t.isIdentifier(typeName, { name: PORT_RUNTIME.portedComponent }) &&
    !site.scope.getBinding(typeName.name) &&
    !isLocalTypeReference(site.get('typeName'))
  );
}

function acceptsWebNode(site: NodePath<TSType>): boolean {
  if (!site.isTSTypeReference() || !t.isIdentifier(site.node.typeName))
    return false;
  if (isLocalTypeReference(site.get('typeName'))) return false;
  const { name } = site.node.typeName;
  const program = site.scope.getProgramParent().path.node;
  if (!t.isProgram(program)) return false;
  const declaration = program.body.find(
    item => t.isTSInterfaceDeclaration(item) && item.id.name === name,
  );
  if (!t.isTSInterfaceDeclaration(declaration) || declaration.extends?.length)
    return false;
  const [member] = declaration.body.body;
  return (
    declaration.body.body.length === 1 &&
    t.isTSPropertySignature(member) &&
    t.isIdentifier(member.key, { name: 'nodeType' }) &&
    t.isTSNumberKeyword(member.typeAnnotation?.typeAnnotation)
  );
}

function acceptsRefComponent(site: NodePath<TSType>): boolean {
  if (!site.isTSTypeReference()) return false;
  return (
    acceptsComponent(site) ||
    importedTypeName(site, REACT_MODULE) === 'ComponentClass'
  );
}

function isRefObjectParam(path: NodePath<TSUnionType>): boolean {
  if (!path.parentPath.isTSTypeParameterInstantiation()) return false;
  const owner = path.parentPath.parentPath;
  if (!owner.isTSTypeReference()) return false;
  const name = importedTypeName(owner, REACT_MODULE);
  return (
    name === REF_OBJECT || name === 'MutableRefObject' || name === TEXT_TYPES[0]
  );
}

function hasChildrenProp(
  properties: import('@babel/types').ObjectPattern['properties'],
): boolean {
  return properties.some(
    prop =>
      (t.isObjectProperty(prop) || t.isObjectMethod(prop)) &&
      t.isIdentifier(prop.key, { name: 'children' }),
  );
}

type IPlainArrow =
  | import('@babel/types').ArrowFunctionExpression
  | import('@babel/types').FunctionExpression;

function initFunctions(node: import('@babel/types').Node): IPlainArrow[] {
  if (t.isArrowFunctionExpression(node) || t.isFunctionExpression(node))
    return [node];
  if (t.isConditionalExpression(node))
    return [
      ...initFunctions(node.consequent),
      ...initFunctions(node.alternate),
    ];
  return [];
}

function childrenArrowParam(
  fn: IPlainArrow,
): import('@babel/types').ObjectPattern | null {
  const [param] = fn.params;
  if (!t.isObjectPattern(param) || !param.typeAnnotation) return null;
  return hasChildrenProp(param.properties) ? param : null;
}

function fcPassthroughParams(
  path: NodePath<TSTypeReference>,
  name: string,
): import('@babel/types').ObjectPattern[] {
  const isFc = name === 'FC' || name === 'FunctionComponent';
  if (!isFc || !path.parentPath.isTSTypeAnnotation()) return [];
  const annotation = path.parentPath;
  const id = annotation.parentPath;
  if (!id.isIdentifier() || id.node.typeAnnotation !== annotation.node)
    return [];
  const declarator = id.parentPath;
  if (!declarator.isVariableDeclarator() || !declarator.node.init) return [];
  return initFunctions(declarator.node.init).flatMap(fn => {
    const param = childrenArrowParam(fn);
    return param ? [param] : [];
  });
}

// The arrow stays a 1-arg function at run time, unlike Svelte's or Angular's component type
export function castFcPassthroughValue(
  path: NodePath<TSTypeReference>,
  name: string,
  adapter: string,
  twin: TSType,
): void {
  if (
    adapter !== '@symbiote-native/svelte' &&
    adapter !== '@symbiote-native/angular'
  )
    return;
  if (fcPassthroughParams(path, name).length === 0) return;
  const annotation = path.parentPath;
  const declarator = annotation?.parentPath?.parentPath;
  if (
    !annotation?.isTSTypeAnnotation() ||
    !declarator?.isVariableDeclarator() ||
    !declarator.node.init
  )
    return;
  declarator.node.init = t.tsAsExpression(
    t.tsAsExpression(declarator.node.init, t.tsUnknownKeyword()),
    t.cloneNode(twin, true),
  );
}

// An `FC` passthrough arrow reads `children` off props, which slots leave out of props types
export function keepFcChildrenParam(
  path: NodePath<TSTypeReference>,
  name: string,
  childType: () => TSType,
): void {
  for (const param of fcPassthroughParams(path, name)) {
    const annotation = param.typeAnnotation;
    if (!t.isTSTypeAnnotation(annotation)) continue;
    const member = t.tsPropertySignature(
      t.identifier('children'),
      t.tsTypeAnnotation(childType()),
    );
    member.optional = true;
    param.typeAnnotation = t.tsTypeAnnotation(
      t.tsIntersectionType([
        annotation.typeAnnotation,
        t.tsTypeLiteral([member]),
      ]),
    );
  }
}

// RN's `View` extends `Component`, but an adapter's host node stands on its own
export function includeHostTarget(
  path: NodePath<TSUnionType>,
  adapter: string,
): void {
  const members = path.get('types');
  const matches = isRefObjectParam(path)
    ? members.some(acceptsRefComponent)
    : members.some(acceptsComponent) &&
      (members.some(acceptsWebNode) || isFindNodeHandleParam(path, adapter));
  if (!matches) return;
  const host = hostNodeType(adapter);
  if (!members.some(member => t.isNodesEquivalent(member.node, host)))
    path.node.types.push(host);
}

export function retypeReactHostRefs(
  program: NodePath<Program>,
  locals: ReadonlySet<string>,
  react: IReactBindings,
  adapter: string,
): void {
  program.traverse({
    TSUnionType: path => includeHostTarget(path, adapter),
    TSIntersectionType(path) {
      if (
        isNativeElementComponentRef(path, {
          program: program.node,
          react,
          localsFor: () => locals,
          isTarget: isRefTarget,
        })
      )
        path.replaceWith(hostNodeType(adapter));
    },
    TSTypeParameterInstantiation(path) {
      if (
        acceptsTextRef(path.parentPath, react) &&
        refersToNativeText(path, path.node)
      )
        path.node.params[0] = hostNodeType(adapter);
    },
    TSTypeReference(path) {
      if (isLocalTypeReference(path.get('typeName'))) return;
      if (isHostRef(path, program.node, react, locals))
        path.replaceWith(hostNodeType(adapter));
    },
    TSTypeQuery(path) {
      if (path.node.extra?.[VIEW_NAME_QUERY] === true) return;
      const { exprName } = path.node;
      if (!t.isIdentifier(exprName) || !locals.has(exprName.name)) return;
      const binding = path.scope.getBinding(exprName.name);
      if (binding?.scope !== program.scope) return;
      const declaration = binding.path.parentPath?.node;
      if (!t.isImportDeclaration(declaration)) return;
      const specifier = binding.path.node;
      const exported = t.isImportSpecifier(specifier)
        ? importedNameOf(specifier)
        : 'default';
      path.node.exprName = t.tsImportType(
        t.cloneNode(declaration.source),
        t.identifier(exported),
      );
    },
  });
}
