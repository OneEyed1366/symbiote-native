import type { NodePath } from '@babel/traverse';
import type {
  Program,
  TSIntersectionType,
  TSType,
  TSTypeReference,
  TSUnionType,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import { importOf } from './native-views.ts';
import { importedTypeName } from './open-types.ts';
import { drawnName, drawnTypeArgument } from './react-type-names.ts';
import {
  REACT_MODULE,
  reactTypeName,
  type IReactBindings,
} from './react-shapes.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';

const COMPONENT_TYPE = 'Component';
const REF_TYPE_NAMES = ['ElementRef', 'ComponentRef'] as const;
const REF_TYPES: ReadonlySet<string> = new Set<(typeof REF_TYPE_NAMES)[number]>(
  REF_TYPE_NAMES,
);
const NATIVE_COMPONENT_SPEC = /(?:^|\/)NativeComponent[^/]*(?:\.[jt]sx?)?$/;
const REACT_NATIVE_ELEMENT = 'ReactNativeElement';
const FIND_NODE_HANDLE = 'findNodeHandle';
const COMPONENT_PROPS_NAMES = [
  'ComponentProps',
  'ComponentPropsWithoutRef',
  'ComponentPropsWithRef',
] as const;
const COMPONENT_PROPS_TYPES: ReadonlySet<string> = new Set<
  (typeof COMPONENT_PROPS_NAMES)[number]
>(COMPONENT_PROPS_NAMES);

function isFindNodeHandleCall(ref: NodePath, adapter: string): boolean {
  const call = ref.parentPath;
  if (
    !call?.isCallExpression() ||
    !call.node.arguments.some(arg => arg === ref.node)
  )
    return false;
  const { callee } = call.node;
  if (!t.isIdentifier(callee)) return false;
  const binding = call.scope.getBinding(callee.name);
  const decl = binding?.path.parentPath?.node;
  const spec = binding?.path.node;
  if (
    !t.isImportDeclaration(decl) ||
    (!t.isImportSpecifier(spec) && !t.isImportDefaultSpecifier(spec))
  )
    return false;
  const source = decl.source.value;
  if (source !== REACT_NATIVE_MODULE && source !== adapter) return false;
  return importedNameOf(spec) === FIND_NODE_HANDLE;
}

export function isFindNodeHandleParam(
  path: NodePath<TSUnionType | TSTypeReference>,
  adapter: string,
): boolean {
  const annotation = path.parentPath;
  if (!annotation?.isTSTypeAnnotation()) return false;
  const param = annotation.parentPath;
  if (!param?.isIdentifier()) return false;
  const fn = param.parentPath;
  if (!fn?.isFunction() || !fn.node.params.includes(param.node)) return false;
  const binding = fn.scope.getBinding(param.node.name);
  return (
    binding?.referencePaths.some(ref => isFindNodeHandleCall(ref, adapter)) ??
    false
  );
}

function isNativeElementType(site: NodePath<TSType>): boolean {
  return (
    site.isTSTypeReference() &&
    importedTypeName(site, REACT_NATIVE_MODULE) === REACT_NATIVE_ELEMENT
  );
}

// `ElementRef<React.ComponentType>` names the host instance of a native component
export function isComponentTypeRef(
  site: NodePath<TSTypeReference>,
  react: IReactBindings,
): boolean {
  const arg = drawnTypeArgument(site.node, react, site, REF_TYPES);
  if (!t.isTSTypeReference(arg) || arg.typeParameters) return false;
  return drawnName(arg, react, site) === 'ComponentType';
}

function isNativeSpecQuery(type: TSType, program: Program): boolean {
  if (t.isTSUnionType(type))
    return (
      type.types.length > 0 &&
      type.types.every(each => isNativeSpecQuery(each, program))
    );
  if (!t.isTSTypeQuery(type) || !t.isIdentifier(type.exprName)) return false;
  const source = importOf(program.body, type.exprName.name)?.source.value ?? '';
  return NATIVE_COMPONENT_SPEC.test(source);
}

// `ElementRef<typeof NativeComponentA | typeof NativeComponentB>` names the host instance
export function isNativeSpecRef(
  site: NodePath<TSTypeReference>,
  program: Program,
  react: IReactBindings,
): boolean {
  const arg = drawnTypeArgument(site.node, react, site, REF_TYPES);
  return arg !== null && isNativeSpecQuery(arg, program);
}

export function isReactType(
  site: NodePath<TSTypeReference>,
  react: IReactBindings,
  matches: (name: string) => boolean,
): boolean {
  const name =
    importedTypeName(site, REACT_MODULE) ?? reactTypeName(site.node, react);
  return name !== null && matches(name);
}

function isNativeComponentProps(
  site: NodePath<TSType>,
  react: IReactBindings,
  isTarget: (
    argPath: NodePath<TSTypeReference>,
    query: TSType,
    locals?: ReadonlySet<string>,
  ) => boolean,
  locals?: ReadonlySet<string>,
): boolean {
  if (!site.isTSTypeReference()) return false;
  if (!isReactType(site, react, name => name === COMPONENT_TYPE)) return false;
  const argPath = site.get('typeParameters.params.0');
  if (Array.isArray(argPath) || !argPath.isTSTypeReference()) return false;
  if (!isReactType(argPath, react, name => COMPONENT_PROPS_TYPES.has(name)))
    return false;
  const [query] = argPath.node.typeParameters?.params ?? [];
  return query ? isTarget(argPath, query, locals) : false;
}

export type INativeElementRefContext = {
  program: Program;
  react: IReactBindings;
  localsFor: (local: string) => ReadonlySet<string> | undefined;
  isTarget: (
    argPath: NodePath<TSTypeReference>,
    query: TSType,
    program: Program,
    locals?: ReadonlySet<string>,
  ) => boolean;
};

export function isNativeElementComponentRef(
  path: NodePath<TSIntersectionType>,
  { program, react, localsFor, isTarget }: INativeElementRefContext,
): boolean {
  const members = path.get('types');
  if (members.length !== 2) return false;
  const [first, second] = members;
  if (!first || !second) return false;
  const check = (elem: NodePath<TSType>, comp: NodePath<TSType>) => {
    if (!isNativeElementType(elem) || !comp.isTSTypeReference()) return false;
    const [arg] = comp.node.typeParameters?.params ?? [];
    const query =
      arg && t.isTSTypeReference(arg)
        ? arg.typeParameters?.params[0]
        : undefined;
    const locals =
      query && t.isTSTypeQuery(query) && t.isIdentifier(query.exprName)
        ? localsFor(query.exprName.name)
        : undefined;
    return isNativeComponentProps(
      comp,
      react,
      (argPath, q, l) => isTarget(argPath, q, program, l),
      locals,
    );
  };
  return check(first, second) || check(second, first);
}
