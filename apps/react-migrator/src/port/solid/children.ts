// A Solid component reads its children as data through a context its reader opens, so a child
// with no view answers with its props, where React hands the reader an element
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Function as IFunction,
  Program,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  childCallbackReferences,
  childrenMethod,
  rewriteToArrayCalls,
} from '../children-calls.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules, IPortRuntime } from '../vue-sfc/hooks.ts';
import { deferred } from './child-data.ts';

function isJsxElementType(annotation: TSType): boolean {
  return (
    t.isTSTypeReference(annotation) &&
    t.isTSQualifiedName(annotation.typeName) &&
    t.isIdentifier(annotation.typeName.left, { name: 'JSX' }) &&
    t.isIdentifier(annotation.typeName.right, { name: 'Element' })
  );
}

function isDrawnLocal(reference: NodePath): boolean {
  if (!reference.isIdentifier()) return false;
  const binding = reference.scope.getBinding(reference.node.name);
  if (!binding?.path.isVariableDeclarator()) return false;
  const { id } = binding.path.node;
  if (!t.isIdentifier(id) || !t.isTSTypeAnnotation(id.typeAnnotation))
    return false;
  return isJsxElementType(id.typeAnnotation.typeAnnotation);
}

// `Children.toArray<ReactElement<P>>(content)` reads the content where the reader opens it
export function lowerChildrenReads(
  fn: NodePath<IFunction>,
  rules: IHookRules,
): void {
  fn.traverse({
    CallExpression(call) {
      const { callee } = call.node;
      const runtimeCall =
        rules.runtime.has(PORT_RUNTIME.children) &&
        t.isMemberExpression(callee, { computed: false }) &&
        t.isIdentifier(callee.object, { name: PORT_RUNTIME.children }) &&
        t.isIdentifier(callee.property, { name: 'forEach' });
      if (!runtimeCall && childrenMethod(call, rules.react) !== 'forEach')
        return;
      for (const reference of childCallbackReferences(call, 'forEach', 1)) {
        const assignment = reference.parentPath;
        if (!assignment?.isAssignmentExpression({ operator: '=' })) continue;
        if (
          assignment.node.right !== reference.node ||
          !reference.isExpression()
        )
          continue;
        if (!isDrawnLocal(assignment.get('left'))) continue;
        reference.replaceWith(deferred(reference.node, rules));
      }
    },
  });
  rewriteToArrayCalls(fn, rules.react, content => {
    rules.runtime.add(PORT_RUNTIME.childElements);
    return t.callExpression(t.identifier(PORT_RUNTIME.childElements), [
      t.arrowFunctionExpression([], content),
    ]);
  });
}

// A component that returns `null` is a child a reader may ask for its props
export function answerReaders(
  component: ArrowFunctionExpression,
  rules: IHookRules,
): void {
  const { body } = component;
  const last = t.isBlockStatement(body) ? body.body.at(-1) : undefined;
  const isReturned =
    t.isReturnStatement(last) && t.isNullLiteral(last.argument);
  if (!isReturned && !t.isNullLiteral(body)) return;
  const [first] = component.params;
  const given = t.isIdentifier(first)
    ? t.identifier(first.name)
    : t.objectExpression([]);
  const answer = t.callExpression(t.identifier(PORT_RUNTIME.asChild), [given]);
  if (t.isReturnStatement(last) && isReturned) last.argument = answer;
  else component.body = answer;
  rules.runtime.add(PORT_RUNTIME.asChild);
}

export function widenChildArrayQueries(root: NodePath<Program>): void {
  root.traverse({
    TSTypeQuery(path) {
      const name = path.node.exprName;
      if (!t.isIdentifier(name)) return;
      const parent = path.parentPath;
      const array = parent.isTSParenthesizedType() ? parent.parentPath : parent;
      if (!array?.isTSArrayType()) return;
      const binding = path.scope.getBinding(name.name);
      if (!binding?.path.isIdentifier() || binding.path.listKey !== 'params')
        return;
      const annotation = binding.path.node.typeAnnotation;
      if (
        !t.isTSTypeAnnotation(annotation) ||
        !isJsxElementType(annotation.typeAnnotation)
      )
        return;
      path.replaceWith(t.cloneNode(annotation.typeAnnotation, true));
    },
  });
}

const CHILD_LIST_METHOD_NAMES = [
  'find',
  'filter',
  'slice',
] as const satisfies readonly (keyof unknown[])[];
const CHILD_LIST_METHODS: ReadonlySet<string> = new Set(
  CHILD_LIST_METHOD_NAMES,
);

// `childElements()` yields tokens that do not satisfy `JSX.Element`; defer them through `DrawNode`
export function deferChildElementJsx(
  fn: NodePath<IFunction>,
  rules: Pick<IHookRules, 'runtime'>,
): void {
  const locals = new Set<string>();
  fn.traverse({
    VariableDeclarator(decl) {
      if (!t.isIdentifier(decl.node.id) || !t.isCallExpression(decl.node.init))
        return;
      let call = decl.node.init;
      const first = call.arguments[0];
      if (
        t.isIdentifier(call.callee, { name: 'createMemo' }) &&
        t.isArrowFunctionExpression(first) &&
        t.isCallExpression(first.body)
      )
        call = first.body;
      const { callee } = call;
      if (t.isIdentifier(callee, { name: PORT_RUNTIME.childElements })) {
        locals.add(decl.node.id.name);
        return;
      }
      if (!t.isMemberExpression(callee, { computed: false })) return;
      const object = t.isCallExpression(callee.object)
        ? callee.object.callee
        : callee.object;
      if (!t.isIdentifier(object) || !locals.has(object.name)) return;
      if (
        t.isIdentifier(callee.property) &&
        CHILD_LIST_METHODS.has(callee.property.name)
      ) {
        locals.add(decl.node.id.name);
      }
    },
  });
  if (locals.size === 0) return;
  fn.traverse({
    JSXExpressionContainer(container) {
      const { expression } = container.node;
      const ref = t.isCallExpression(expression)
        ? expression.callee
        : expression;
      if (!t.isIdentifier(ref) || !locals.has(ref.name)) return;
      if (!t.isExpression(expression)) return;
      container.node.expression = deferred(expression, rules);
    },
  });
}

function returnsElementType(typeNode: TSType): boolean {
  if (isJsxElementType(typeNode)) return true;
  if (
    t.isTSTypeReference(typeNode) &&
    t.isIdentifier(typeNode.typeName, { name: 'ReactElement' })
  ) {
    return true;
  }
  if (t.isTSArrayType(typeNode))
    return returnsElementType(typeNode.elementType);
  return t.isTSUnionType(typeNode) && typeNode.types.some(returnsElementType);
}

// Solid's `cloneElement` fallback returns `IDrawn`, which must be deferred to satisfy `JSX.Element`
export function deferCloneElementReturns(
  root: NodePath<Program>,
  react: IHookRules['react'],
  runtime: Set<IPortRuntime>,
): void {
  const cloneNames = new Set(
    [...react.entries()]
      .filter(([, imported]) => imported === PORT_RUNTIME.cloneElement)
      .map(([local]) => local),
  );
  if (cloneNames.size === 0) return;
  root.traverse({
    Function(fnPath) {
      const ret = fnPath.node.returnType;
      if (
        !t.isTSTypeAnnotation(ret) ||
        !returnsElementType(ret.typeAnnotation)
      ) {
        return;
      }
      fnPath.traverse({
        CallExpression(call) {
          if (
            !t.isIdentifier(call.node.callee) ||
            !cloneNames.has(call.node.callee.name)
          ) {
            return;
          }
          const arrow = call.parentPath;
          const wrapper = arrow?.isArrowFunctionExpression()
            ? arrow.parentPath
            : null;
          if (
            wrapper?.isCallExpression() === true &&
            t.isIdentifier(wrapper.node.callee, { name: PORT_RUNTIME.drawNode })
          ) {
            return;
          }
          call.replaceWith(deferred(call.node, { runtime }));
          call.skip();
        },
      });
    },
  });
  root.scope.crawl();
}
