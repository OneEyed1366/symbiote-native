// Recognises the React forms a port has a rule for: components, hooks, contexts, React calls
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  CallExpression,
  Expression,
  FunctionExpression,
  Function as IFunction,
  Node,
  Program,
  Statement,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  someNode,
  traverse,
} from '../source-graph.ts';
import { isLocalTypeReference } from './open-types.ts';

export const REACT_MODULE = 'react';

export { thisMemberName } from '../this-member.ts';
const COMPONENT_NAME = /^[A-Z]/;
const HOOK_NAME = /^use[A-Z]/;

export const REACT_API = {
  createContext: 'createContext',
  forwardRef: 'forwardRef',
  memo: 'memo',
  useContext: 'useContext',
  useState: 'useState',
  useReducer: 'useReducer',
  useMemo: 'useMemo',
  useCallback: 'useCallback',
  useRef: 'useRef',
  useId: 'useId',
  useEffect: 'useEffect',
  useLayoutEffect: 'useLayoutEffect',
  useImperativeHandle: 'useImperativeHandle',
} as const;
export type IReactApi = (typeof REACT_API)[keyof typeof REACT_API];

const WRAPPERS: ReadonlySet<string> = new Set<IReactApi>([
  REACT_API.forwardRef,
  REACT_API.memo,
]);

// What a component calls its one argument, in React and in a port
export const PROPS = 'props';
// A name for React devtools and nothing else, so a port drops it
export const DISPLAY_NAME = 'displayName';

export const isComponentName = (name: string): boolean =>
  COMPONENT_NAME.test(name);
export const isHookName = (name: string): boolean => HOOK_NAME.test(name);

export function isFunctionValue(
  node: Node | null | undefined,
): node is ArrowFunctionExpression | FunctionExpression {
  return t.isArrowFunctionExpression(node) || t.isFunctionExpression(node);
}

export function unwrapCasts(node: Node): Node {
  return t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node)
    ? unwrapCasts(node.expression)
    : node;
}

// Local name -> imported name of every `react` import; a namespace import maps to NAMESPACE
export type IReactBindings = ReadonlyMap<string, string>;
export const NAMESPACE = '*';
export const TYPE_ONLY = 'type';

export function reactTypeName(
  reference: import('@babel/types').TSTypeReference,
  react: IReactBindings,
): string | null {
  const { typeName } = reference;
  if (!t.isTSQualifiedName(typeName) || !t.isIdentifier(typeName.left))
    return null;
  return react.get(typeName.left.name) === NAMESPACE
    ? typeName.right.name
    : null;
}

export function reactBindings(
  program: NodePath<Program>,
  withTypes = false,
): Map<string, string> {
  const react = new Map<string, string>();
  for (const statement of program.node.body) {
    if (
      !t.isImportDeclaration(statement) ||
      statement.source.value !== REACT_MODULE
    )
      continue;
    if (statement.importKind === TYPE_ONLY && !withTypes) continue;
    for (const specifier of statement.specifiers) {
      const imported = importedNameOf(specifier);
      react.set(
        specifier.local.name,
        imported === DEFAULT_EXPORT ? NAMESPACE : imported,
      );
    }
  }
  return react;
}

export function reactBindingsWithNamespace(
  program: NodePath<Program>,
): Map<string, string> {
  const react = reactBindings(program, true);
  if (!program.scope.hasBinding('React')) react.set('React', NAMESPACE);
  return react;
}

export function reactImportOf(
  path: NodePath,
  name: string,
  react: IReactBindings,
): string | undefined {
  const imported = react.get(name);
  if (imported === undefined || isLocalTypeReference(path)) return undefined;
  const declaration = path.scope.getBinding(name)?.path.parentPath;
  const isReact =
    declaration?.isImportDeclaration() &&
    declaration.node.source.value === REACT_MODULE;
  return isReact ? imported : undefined;
}

// `useState()`, `useS()` from `{ useState as useS }` and `React.useState()` all read `useState`
export function reactCallName(
  call: CallExpression,
  react: IReactBindings,
): string | null {
  const { callee } = call;
  if (t.isIdentifier(callee)) {
    const imported = react.get(callee.name);
    return imported === undefined || imported === NAMESPACE ? null : imported;
  }
  if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.object))
    return null;
  const isNamespaceCall = react.get(callee.object.name) === NAMESPACE;
  return isNamespaceCall && t.isIdentifier(callee.property)
    ? callee.property.name
    : null;
}

// `forwardRef(...)` and `memo(...)` wrap a component, so what they hold is one
export const isWrapperCall = (
  call: CallExpression,
  react: IReactBindings,
): boolean => WRAPPERS.has(reactCallName(call, react) ?? '');

export function containsJsx(node: Node): boolean {
  let hasJsx = false;
  const stopAtJsx = (path: NodePath): void => {
    hasJsx = true;
    path.stop();
  };
  traverse(node, {
    noScope: true,
    JSXElement: stopAtJsx,
    JSXFragment: stopAtJsx,
  });
  return hasJsx;
}

// Walks by hand: a scopeless `traverse` caches paths that a later scoped traverse then trips on
function walkOwn(node: Node, visit: (each: Node) => void): void {
  visit(node);
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child: unknown = Reflect.get(node, key);
    for (const each of Array.isArray(child) ? child : [child]) {
      // The returns and calls of a callback inside belong to the callback
      if (t.isNode(each) && !t.isFunction(each)) walkOwn(each, visit);
    }
  }
}

// Draws nothing: every `return` of its own is `null`, and it calls a hook or takes props to be read
export function isHeadless(fn: IFunction): boolean {
  let hasHook = false;
  // An arrow that is `null` returns it as its body
  let hasNullReturn = t.isNullLiteral(fn.body);
  let hasOtherReturn = false;
  walkOwn(fn.body, each => {
    if (
      t.isCallExpression(each) &&
      t.isIdentifier(each.callee) &&
      isHookName(each.callee.name)
    )
      hasHook = true;
    if (!t.isReturnStatement(each)) return;
    if (t.isNullLiteral(each.argument)) hasNullReturn = true;
    else hasOtherReturn = true;
  });
  const isRead = hasHook || fn.params.length > 0;
  return isRead && hasNullReturn && !hasOtherReturn;
}

// The cast supplies the props and generic parameters missing from the arrow
function castComponent(path: NodePath<import('@babel/types').TSAsExpression>) {
  const fn = path.get('expression');
  const signature = path.node.typeAnnotation;
  if (!fn.isArrowFunctionExpression() || !t.isTSFunctionType(signature))
    return null;
  if (fn.node.params.length !== 1 || signature.parameters.length !== 1)
    return null;
  const [param] = fn.node.params;
  const [input] = signature.parameters;
  if (!t.isIdentifier(param) || !t.isIdentifier(input)) return null;
  if (!t.isTSTypeAnnotation(input.typeAnnotation) || fn.node.typeParameters)
    return null;
  param.typeAnnotation ??= t.cloneNode(input.typeAnnotation);
  fn.node.typeParameters = signature.typeParameters;
  return fn;
}

// `forwardRef(fn)` and `memo(fn)` hand back the render function inside, `fn` hands back itself
export function unwrapComponent(
  path: NodePath<Expression>,
  react: IReactBindings,
): NodePath<IFunction> | null {
  if (path.isArrowFunctionExpression() || path.isFunctionExpression())
    return path;
  if (path.isTSAsExpression()) return castComponent(path);
  if (!path.isCallExpression()) return null;
  const name = reactCallName(path.node, react);
  if (name === null || !WRAPPERS.has(name)) return null;
  const [inner] = path.get('arguments');
  return inner?.isExpression() ? unwrapComponent(inner, react) : null;
}

// The function `forwardRef(Named)` or `memo(forwardRef(Named))` is handed by name
function wrappedName(
  node: Node | null | undefined,
  react: IReactBindings,
): string | null {
  if (!t.isCallExpression(node) || !isWrapperCall(node, react)) return null;
  const [inner] = node.arguments;
  return t.isIdentifier(inner) ? inner.name : wrappedName(inner, react);
}

// A port draws a component with no wrapper, so an export of a wrapped one is an export of it
export function exportUnwrapped(
  statement: NodePath<Statement>,
  react: IReactBindings,
): void {
  if (statement.isExportDefaultDeclaration()) {
    const name = wrappedName(statement.node.declaration, react);
    if (name !== null) statement.node.declaration = t.identifier(name);
    return;
  }
  const declaration = statement.isExportNamedDeclaration()
    ? statement.node.declaration
    : null;
  if (
    !t.isVariableDeclaration(declaration) ||
    declaration.declarations.length !== 1
  )
    return;
  const [{ id, init }] = declaration.declarations;
  const name = wrappedName(init, react);
  if (name === null || !t.isIdentifier(id)) return;
  const alias = t.exportSpecifier(t.identifier(name), t.identifier(id.name));
  statement.replaceWith(t.exportNamedDeclaration(null, [alias]));
}

export function isCreateContext(
  node: Node | null | undefined,
  react: IReactBindings,
) {
  return (
    t.isCallExpression(node) &&
    reactCallName(node, react) === REACT_API.createContext
  );
}

export function memoBody(init: Expression, react: IReactBindings) {
  const isMemo =
    t.isCallExpression(init) &&
    reactCallName(init, react) === REACT_API.useMemo;
  const getter = isMemo ? init.arguments[0] : undefined;
  return t.isArrowFunctionExpression(getter) ? getter.body : init;
}

function isDisplayNameAssignment(statement: Statement): boolean {
  if (!t.isExpressionStatement(statement)) return false;
  const { expression } = statement;
  return (
    t.isAssignmentExpression(expression) &&
    t.isMemberExpression(expression.left) &&
    t.isIdentifier(expression.left.property, { name: DISPLAY_NAME })
  );
}

// `if (isDev) { X.displayName = 'X' }` names a React devtools entry; Vue has no such field
export function isDisplayNameBlock(statement: Statement): boolean {
  if (isDisplayNameAssignment(statement)) return true;
  if (!t.isIfStatement(statement) || statement.alternate) return false;
  const { consequent } = statement;
  const body = t.isBlockStatement(consequent) ? consequent.body : [consequent];
  return body.every(isDisplayNameAssignment);
}

// Takes the flag along when only dropped blocks read it, or the port declares it for nothing.
// A value from a call stays: the call may do more than answer
export function dropDisplayNameBlock(block: NodePath<Statement>): void {
  const { node, scope } = block;
  const flag =
    t.isIfStatement(node) && t.isIdentifier(node.test) ? node.test.name : null;
  block.remove();
  if (flag === null) return;
  scope.crawl();
  const binding = scope.getBinding(flag);
  const declaration = binding?.path.parentPath;
  // Babel counts an `export` as a read, so an exported flag stays too
  if (
    binding?.referencePaths.length !== 0 ||
    !declaration?.isVariableDeclaration()
  )
    return;
  const isOwn = declaration.node.declarations.length === 1;
  const makesCall = someNode(
    declaration.node,
    each => t.isCallExpression(each) || t.isNewExpression(each),
  );
  if (isOwn && !makesCall) declaration.remove();
}

const FRAGMENT_NAME = 'Fragment';

export function normalizeBareReactFragments(root: NodePath): void {
  root.traverse({
    JSXElement(path) {
      const { openingElement, children } = path.node;
      const hasOnlyStaticKey = openingElement.attributes.every(
        attribute =>
          t.isJSXAttribute(attribute) &&
          t.isJSXIdentifier(attribute.name, { name: 'key' }) &&
          t.isStringLiteral(attribute.value),
      );
      if (!hasOnlyStaticKey) return;
      const { name } = openingElement;
      if (!t.isJSXMemberExpression(name)) return;
      if (!t.isJSXIdentifier(name.object)) return;
      if (!t.isJSXIdentifier(name.property, { name: FRAGMENT_NAME })) return;
      const binding = path.scope.getBinding(name.object.name)?.path;
      if (!binding || !t.isImportDeclaration(binding.parent)) return;
      if (binding.parent.source.value !== REACT_MODULE) return;
      if (binding.parent.importKind === 'type') return;
      if (
        !binding.isImportDefaultSpecifier() &&
        !binding.isImportNamespaceSpecifier()
      )
        return;
      path.replaceWith(
        t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), children),
      );
    },
  });
}
