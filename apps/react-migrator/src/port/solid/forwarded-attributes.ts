import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { KEY_PROP } from '../vue-sfc/template.ts';
import { REF_PROP } from '../vue-sfc/template-attributes.ts';

// Solid reads forwarded values reactively through getters
export function preserveForwardedAttributes(program: NodePath<Program>): void {
  program.traverse({
    JSXOpeningElement(path) {
      const attributes = path.node.attributes;
      const first = attributes.findIndex(attr => t.isJSXSpreadAttribute(attr));
      if (first < 0) return;
      const restored = attributes.slice(first + 1).filter(attr => {
        if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name))
          return false;
        if (attr.name.name === REF_PROP || attr.name.name === KEY_PROP)
          return false;
        if (!t.isJSXExpressionContainer(attr.value)) return false;
        const value = attr.value.expression;
        if (
          !t.isMemberExpression(value, { computed: false }) ||
          !t.isIdentifier(value.object) ||
          !t.isIdentifier(value.property, { name: attr.name.name })
        )
          return false;
        const binding = path.scope.getBinding(value.object.name);
        if (!binding?.path.isIdentifier()) return false;
        const owner = binding.path.parentPath;
        return (
          owner?.isFunction() === true &&
          owner.node.params.includes(binding.path.node)
        );
      });
      for (const attr of restored) {
        if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name)) continue;
        if (
          !t.isJSXExpressionContainer(attr.value) ||
          !t.isExpression(attr.value.expression)
        )
          continue;
        const getter = t.objectMethod(
          'get',
          t.identifier(attr.name.name),
          [],
          t.blockStatement([t.returnStatement(attr.value.expression)]),
        );
        const index = attributes.indexOf(attr);
        attributes.splice(
          index,
          1,
          t.jsxSpreadAttribute(t.objectExpression([getter])),
        );
      }
    },
  });
}
