// Rewrites `Children.toArray` in a Svelte component to read from its context child registry
import type { NodePath } from '@babel/traverse';
import type { BlockStatement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { rewriteToArrayCalls } from '../children-calls.ts';
import { propsTypeOf } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { restChildReads } from '../vue-sfc/slot-reads.ts';
import { projectRestQueries } from '../vue-sfc/whole-props.ts';

function lowerRegistryReads(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): boolean {
  let reader: string | null = null;
  return rewriteToArrayCalls(body, rules.react, () => {
    if (reader === null) {
      reader = body.scope.generateUid('children');
      rules.runtime.add(PORT_RUNTIME.childElements);
      const init = t.callExpression(
        t.identifier(PORT_RUNTIME.childElements),
        [],
      );
      const decl = t.variableDeclaration('const', [
        t.variableDeclarator(t.identifier(reader), init),
      ]);
      body.unshiftContainer('body', decl);
    }
    return t.callExpression(t.identifier(reader), []);
  });
}

export function lowerSvelteChildren(
  body: NodePath<BlockStatement>,
  props: IProps,
  rules: IHookRules,
): string | null {
  const hasRegistry = lowerRegistryReads(body, rules);
  const owner = body.parentPath;
  if (!owner.isFunction()) return null;
  owner.scope.crawl();
  const declared = propsTypeOf(owner);
  if (declared && props.restName !== null) {
    projectRestQueries(owner, props.restName, declared.typeAnnotation);
  }
  const reads = restChildReads(owner, props);
  if (reads.length === 0)
    return hasRegistry ? (props.childrenName ?? 'children') : null;
  const snippet = owner.scope.generateUidIdentifier('children');
  for (const read of reads) read.replaceWith(t.cloneNode(snippet));
  return snippet.name;
}
