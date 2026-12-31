import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Function as IFunction,
  FunctionDeclaration,
  Identifier,
  JSXElement,
  JSXExpressionContainer,
} from '@babel/types';
import { babelTypes as t, parseSource } from '../../source-graph.ts';
import { REACT_NATIVE_MODULE } from './sfc-imports.ts';
import {
  PORT_RUNTIME,
  VUE_RUNTIME,
  type IPortRuntime,
} from './runtime-names.ts';

// Native scroll hosts take the refresh element as a child
export function wrapScrollFactory(
  fn: NodePath<FunctionDeclaration>,
  inner: CallExpression,
  context: Identifier,
): void {
  if (!fn.node.extra?.forwardsHost) return;
  const program = fn.scope.getProgramParent().path;
  if (!program.isProgram()) return;
  const render = program.scope.generateUidIdentifier('renderWrappedHost');
  const isVNode = program.scope.generateUidIdentifier('isVNode');
  const source = `
    function ${render.name}(type: import('${VUE_RUNTIME}').Component | string, props: Record<string, unknown> & { ref?: import('${VUE_RUNTIME}').VNodeRef }, slots: import('${VUE_RUNTIME}').Slots) {
      if (type === 'scroll-view') {
        const { refreshControl, ...rest } = props;
        const children = slots.default?.() ?? [];
        return h(type, rest, ${isVNode.name}(refreshControl) ? [refreshControl, ...children] : children);
      }
      return typeof type === 'string' ? h(type, props, slots.default?.()) : h(type, props, slots);
    }
  `;
  program.unshiftContainer(
    'body',
    parseSource(source, 'scroll-host.ts').program.body,
  );
  program.unshiftContainer(
    'body',
    t.importDeclaration(
      [t.importSpecifier(isVNode, t.identifier('isVNode'))],
      t.stringLiteral(VUE_RUNTIME),
    ),
  );
  inner.callee = render;
  inner.arguments[2] = t.memberExpression(
    t.cloneNode(context),
    t.identifier('slots'),
  );
}

export function lowerScrollRefresh(
  fn: NodePath<IFunction>,
  runtime: Set<IPortRuntime>,
  isTemplate: boolean,
): void {
  fn.traverse({
    JSXElement(path) {
      const opening = path.get('openingElement');
      if (
        !opening.get('name').referencesImport(REACT_NATIVE_MODULE, 'ScrollView')
      )
        return;
      const attrs = opening.node.attributes;
      const attr = attrs.at(-1);
      if (
        !t.isJSXAttribute(attr) ||
        !t.isJSXIdentifier(attr.name, { name: 'refreshControl' })
      )
        return;
      if (
        !t.isJSXExpressionContainer(attr.value) ||
        !t.isExpression(attr.value.expression)
      )
        return;
      const expression = attr.value.expression;
      let child: JSXElement | JSXExpressionContainer =
        t.jsxExpressionContainer(expression);
      if (isTemplate) {
        const name = t.jsxIdentifier(PORT_RUNTIME.drawNode);
        const value = t.jsxAttribute(
          t.jsxIdentifier('value'),
          t.jsxExpressionContainer(expression),
        );
        child = t.jsxElement(
          t.jsxOpeningElement(name, [value], true),
          null,
          [],
          true,
        );
        runtime.add(PORT_RUNTIME.drawNode);
      }
      attrs.pop();
      path.node.children.unshift(child);
      if (opening.node.selfClosing) {
        opening.node.selfClosing = false;
        path.node.closingElement = t.jsxClosingElement(
          t.cloneNode(opening.node.name),
        );
      }
    },
  });
}
