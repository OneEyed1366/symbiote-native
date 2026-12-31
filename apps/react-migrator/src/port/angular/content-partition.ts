// Kept apart so content-tree stays readable: partition slots and fragments share one rule
import type { Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  isPartitionConditional,
  partitionFallbackOf,
  partitionHasAnyTest,
  partitionMemberSlot,
} from './child-partition.ts';
import type { IAngularPartition } from './child-partition.ts';

type IChild = JSXElement['children'][number];

type IPartitionHelpers<TPart, TDrawn, TContent> = {
  partition?: IAngularPartition | null;
  childrenName: string | null;
  tally: { count: number };
  drawElement: (element: JSXElement) => TDrawn | null;
  drawParts: (node: { children: IChild[] }) => TPart[] | null;
  selectPart: (component: string, query: string) => TPart;
  branchPart: (
    key: string,
    test: Expression,
    thenParts: TPart[],
    elseParts: TPart[],
  ) => TPart;
  contentOfParts: (parts: TPart[]) => TContent;
  refuse: () => never;
};

export function partitionPartOf<TPart, TDrawn extends TPart, TContent>(
  child: IChild,
  helpers: IPartitionHelpers<TPart, TDrawn, TContent>,
): TPart | null {
  const { partition } = helpers;
  if (!partition || !t.isJSXExpressionContainer(child)) return null;
  if (!t.isExpression(child.expression)) return null;
  const direct = partitionMemberSlot(child.expression, partition);
  if (direct) return helpers.selectPart(direct.component, direct.query);
  const fallback = partitionFallbackOf(child.expression, partition);
  if (!fallback || !t.isJSXElement(fallback.fallback)) return null;
  const drawn = helpers.drawElement(fallback.fallback);
  if (!drawn) return null;
  const key = `drawn${helpers.tally.count++}`;
  const test = t.callExpression(t.identifier(fallback.slot.query), []);
  const selected = helpers.selectPart(
    fallback.slot.component,
    fallback.slot.query,
  );
  return helpers.branchPart(key, test, [selected], [drawn]);
}

export function partitionContentOf<TPart, TDrawn extends TPart, TContent>(
  only: IChild,
  helpers: IPartitionHelpers<TPart, TDrawn, TContent>,
): TContent | null {
  const { partition } = helpers;
  if (!partition || !t.isJSXExpressionContainer(only)) return null;
  if (!t.isExpression(only.expression)) return null;
  if (!isPartitionConditional(only.expression, helpers.childrenName))
    return null;
  const thenParts = helpers.drawParts(only.expression.consequent);
  const elseParts = helpers.drawParts(only.expression.alternate);
  if (!thenParts || !elseParts) return helpers.refuse();
  const key = `drawn${helpers.tally.count++}`;
  const test = partitionHasAnyTest(partition);
  return helpers.contentOfParts([
    helpers.branchPart(key, test, thenParts, elseParts),
  ]);
}
