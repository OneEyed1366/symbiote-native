import type { NodePath } from '@babel/traverse';
import type { Function as IFunction } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { attrsType } from '../codegen.ts';
import { renderProps } from './factory.ts';
import { VUE_API, type IVueApi } from './runtime-names.ts';
import { TAG_KIND, listRenderer, type ITemplateHost } from './template.ts';

export function lowerScrollRenderer(
  fn: NodePath<IFunction>,
  tagOf: ITemplateHost['tagOf'],
  apis: Set<IVueApi>,
): void {
  fn.traverse({
    ReturnStatement(path) {
      if (path.getFunctionParent() !== fn) return;
      const root = path.get('argument');
      if (!root.isJSXElement() || root.node.children.length) return;
      const attr = listRenderer(root);
      if (!t.isJSXAttribute(attr) || !t.isJSXExpressionContainer(attr.value))
        return;
      const render = attr.value.expression;
      if (!t.isArrowFunctionExpression(render) || !t.isJSXElement(render.body))
        return;
      const [input] = render.params;
      if (t.isIdentifier(input))
        input.typeAnnotation ??= t.tsTypeAnnotation(attrsType());
      const child = render.body;
      if (child.children.length || fn.scope.hasBinding(VUE_API.h)) return;
      const tag = tagOf(child.openingElement.name);
      if (tag.kind !== TAG_KIND.component) return;
      const type = /^[a-z]/.test(tag.name)
        ? t.stringLiteral(tag.name)
        : t.identifier(tag.name);
      const props = t.objectExpression(renderProps(child, null));
      apis.add(VUE_API.h);
      render.body = t.callExpression(t.identifier(VUE_API.h), [type, props]);
      const name = fn.scope.generateUidIdentifier('renderScroll');
      attr.value.expression = name;
      path.insertBefore(
        t.variableDeclaration('const', [
          t.variableDeclarator(t.cloneNode(name), render),
        ]),
      );
      root.node.extra = { ...root.node.extra, forwardsListSlots: true };
    },
  });
}
