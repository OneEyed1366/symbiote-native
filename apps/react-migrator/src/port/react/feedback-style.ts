import type { NodePath } from '@babel/traverse';
import type { JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// Native feedback clones its child without forwarding the wrapper style
export function dropFeedbackStyle(
  path: NodePath<JSXElement>,
  tag: string,
): void {
  if (tag !== 'touchable-native-feedback') return;
  for (const attribute of path.get('openingElement').get('attributes')) {
    if (!attribute.isJSXAttribute()) continue;
    if (!t.isJSXIdentifier(attribute.node.name, { name: 'style' })) continue;
    const value = attribute.get('value');
    if (!value.isJSXExpressionContainer()) continue;
    if (value.get('expression').isPure()) attribute.remove();
  }
}
