import type {
  ArrowFunctionExpression,
  JSXElement,
  Node,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import type { factoryParts } from './named-factory.ts';
import { reactTypeName } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';

type IParts = ReturnType<typeof factoryParts>;

export const UNSUPPORTED_CHILDREN =
  'unsupported JSX children in a component factory';
const PARAM_KIND = 'param';
export const CHILDREN = 'children';
export const REF_ATTR = 'ref';
const REF_TYPE = 'Ref';

// Targets that receive `ref` as a prop rewrite `React.Ref<T>` before `retypeReact` runs
export function keepPropRefTypes(
  wrapper: IParts['wrapper'],
  react: IReactBindings,
  makeRef: (arg: TSType) => TSType,
): void {
  const owner = wrapper.body.parentPath;
  if (!owner?.isFunction()) return;
  owner.get('params')[0]?.traverse({
    TSTypeReference(path) {
      if (reactTypeName(path.node, react) !== REF_TYPE) return;
      const args = path.node.typeParameters?.params;
      if (args?.length !== 1) return;
      path.replaceWith(makeRef(args[0]));
    },
  });
}

// Destructuring `children` would remove the slot before the reducer sees it
function isPropsRest(
  { props, body }: IParts['wrapper'],
  name: string,
): boolean {
  const declaration = body.scope.getBinding(name)?.path;
  if (!declaration?.isVariableDeclarator()) return false;
  const { id, init } = declaration.node;
  if (!t.isObjectPattern(id) || !t.isIdentifier(init, { name: props?.name }))
    return false;
  const last = id.properties.at(-1);
  if (!t.isRestElement(last) || !t.isIdentifier(last.argument, { name }))
    return false;
  return id.properties.every(
    prop =>
      t.isRestElement(prop) ||
      (!prop.computed &&
        t.isIdentifier(prop.key) &&
        prop.key.name !== CHILDREN),
  );
}

function writesChildProps(
  reducer: ArrowFunctionExpression,
  name: string,
): boolean {
  const [result, key] = reducer.params;
  if (!t.isIdentifier(result) || !t.isIdentifier(key)) return false;
  if (
    someNode(reducer.body, node => {
      if (!t.isBinaryExpression(node)) return false;
      if (!['===', '==', '!==', '!='].includes(node.operator)) return false;
      const isPair = (a: Node, b: Node) =>
        t.isIdentifier(a, { name: key.name }) &&
        t.isStringLiteral(b, { value: CHILDREN });
      return isPair(node.left, node.right) || isPair(node.right, node.left);
    })
  )
    return false;
  return someNode(reducer.body, node => {
    const field = `${result.name}.${name}`;
    if (
      t.isCallExpression(node) &&
      t.matchesPattern(node.callee, 'Object.assign')
    )
      return t.matchesPattern(node.arguments[0], field);
    if (!t.isAssignmentExpression(node) || !t.isMemberExpression(node.left))
      return false;
    const { left } = node;
    return (
      left.computed &&
      t.matchesPattern(left.object, field) &&
      t.isIdentifier(left.property, { name: key.name })
    );
  });
}

function extractReducerInfo(
  init: Node | null | undefined,
): { restName: string; reducer: ArrowFunctionExpression } | null {
  if (!t.isCallExpression(init) || !t.isMemberExpression(init.callee))
    return null;
  const { object, property } = init.callee;
  if (
    !t.isIdentifier(property, { name: 'reduce' }) ||
    !t.isCallExpression(object)
  )
    return null;
  const [rest] = object.arguments;
  if (!t.isIdentifier(rest) || !t.matchesPattern(object.callee, 'Object.keys'))
    return null;
  const [reducer] = init.arguments;
  if (!t.isArrowFunctionExpression(reducer)) return null;
  return { restName: rest.name, reducer };
}

function receivesRest(
  wrapper: IParts['wrapper'],
  name: string,
  { allowsDirectProps = false }: { allowsDirectProps?: boolean } = {},
): boolean {
  if (allowsDirectProps && name === wrapper.props?.name) return true;
  if (isPropsRest(wrapper, name)) return true;
  const declaration = wrapper.body.scope.getBinding(name)?.path;
  if (!declaration?.isVariableDeclarator()) return false;
  const { id, init } = declaration.node;
  if (!t.isObjectPattern(id)) return false;
  const info = extractReducerInfo(init);
  if (!info) return false;
  const isSource =
    info.restName === wrapper.props?.name ||
    isPropsRest(wrapper, info.restName);
  return isSource && writesChildProps(info.reducer, name);
}

function hasBlockedOuterAttr(
  outer: JSXElement['openingElement'],
  allowsOuterRef: boolean,
): boolean {
  return outer.attributes.some(
    attr =>
      t.isJSXAttribute(attr) &&
      t.isJSXIdentifier(attr.name) &&
      (attr.name.name === CHILDREN ||
        (!allowsOuterRef && attr.name.name === REF_ATTR)),
  );
}

function childTag(wrapper: IParts['wrapper'], element: JSXElement): string {
  const children = t.react.buildChildren(element);
  const [child] = children;
  if (
    children.length !== 1 ||
    !t.isJSXElement(child) ||
    child.children.length > 0
  )
    return refuse(UNSUPPORTED_CHILDREN);
  const { name } = child.openingElement;
  if (!t.isJSXIdentifier(name) || !/^[A-Z]/.test(name.name))
    return refuse(UNSUPPORTED_CHILDREN);
  const { scope } = wrapper.body;
  const binding = scope.getBinding(name.name);
  if (binding?.kind !== PARAM_KIND || binding.scope !== scope.parent)
    return refuse(UNSUPPORTED_CHILDREN);
  return name.name;
}

export function wrappedChild(
  { wrapper, view }: IParts,
  options: { allowsOuterRef?: boolean; allowsDirectProps?: boolean } = {},
) {
  const { allowsOuterRef = false, allowsDirectProps = false } = options;
  if (
    view.isIntrinsic ||
    hasBlockedOuterAttr(view.element.openingElement, allowsOuterRef)
  )
    return refuse(UNSUPPORTED_CHILDREN);
  const tag = childTag(wrapper, view.element);
  const [child] = t.react.buildChildren(view.element);
  if (!t.isJSXElement(child)) return refuse(UNSUPPORTED_CHILDREN);
  const [first] = child.openingElement.attributes;
  if (!t.isJSXSpreadAttribute(first) || !t.isIdentifier(first.argument))
    return refuse(UNSUPPORTED_CHILDREN);
  if (!receivesRest(wrapper, first.argument.name, { allowsDirectProps }))
    return refuse(UNSUPPORTED_CHILDREN);
  return { child, tag };
}
