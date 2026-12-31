// Rewrites `Children.toArray` in a Svelte component to read from its context child registry
import type { NodePath } from '@babel/traverse';
import type { BlockStatement, JSXElement } from '@babel/types';
import type { ITemplateHost } from '../vue-sfc/template.ts';
import { babelTypes as t } from '../../source-graph.ts';
import { rewriteToArrayCalls } from '../children-calls.ts';
import { lowerSvelteChildPartitions } from './child-partition.ts';
import { propsTypeOf } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { restChildReads } from '../vue-sfc/slot-reads.ts';
import { projectRestQueries } from '../vue-sfc/whole-props.ts';

export function forwardChildData(
  element: JSXElement,
  name: string,
  host: ITemplateHost,
  snippets: string[],
): string {
  const children = element.children.filter(
    child => !t.isJSXText(child) || child.value.trim() !== '',
  );
  if (children.length !== 1 || !t.isJSXExpressionContainer(children[0]))
    return '';
  const value = children[0].expression;
  if (!t.isIdentifier(value) || value.name !== host.childrenName) return '';
  const snippet = host.body.scope.generateUid('childSnippet');
  host.runtime.add(PORT_RUNTIME.drawNode);
  host.runtime.add(PORT_RUNTIME.pageSnippet);
  snippets.push(
    `{#snippet ${snippet}()}<DrawNode value={${value.name}} />{/snippet}`,
  );
  element.children = [];
  return ` children={('readsChildrenAsData' in ${name} && ${name}.readsChildrenAsData) ? pageSnippet(${snippet}, () => ${value.name}) : ${snippet}}`;
}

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
  const hasPartition = lowerSvelteChildPartitions(body, rules);
  const owner = body.parentPath;
  if (!owner.isFunction()) return null;
  owner.scope.crawl();
  const declared = propsTypeOf(owner);
  if (declared && props.restName !== null) {
    projectRestQueries(owner, props.restName, declared.typeAnnotation);
  }
  const reads = restChildReads(owner, props);
  if (reads.length === 0)
    return hasRegistry || hasPartition
      ? (props.childrenName ?? 'children')
      : null;
  const snippet = owner.scope.generateUidIdentifier('children');
  for (const read of reads) read.replaceWith(t.cloneNode(snippet));
  return snippet.name;
}
