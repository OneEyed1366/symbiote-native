import type { Node } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

export function thisMemberName(node: Node | null | undefined) {
  if (
    !t.isMemberExpression(node, { computed: false }) ||
    !t.isThisExpression(node.object)
  )
    return;
  if (t.isIdentifier(node.property)) return node.property.name;
}
