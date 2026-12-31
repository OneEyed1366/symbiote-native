// Snapshots defaulted props checked with `typeof` before prop reads expand to ternaries
import type { Function as IFunction } from '@babel/types';
import type { NodePath } from '@babel/traverse';
import { babelTypes as t } from '../../source-graph.ts';
import { boundName, componentShape } from '../vue-sfc/component.ts';
import { snapshotElementReads } from '../vue-sfc/element-reads.ts';

export function snapshotTypeofProps(fn: NodePath<IFunction>): void {
  const { props } = componentShape(fn);
  for (const property of props.kept) {
    if (!t.isObjectProperty(property) || !t.isAssignmentPattern(property.value))
      continue;
    const name = boundName(property);
    const binding = fn.scope.getBinding(name);
    const hasTypeofGuard = binding?.referencePaths.some(path =>
      path.parentPath?.isUnaryExpression({ operator: 'typeof' }),
    );
    if (!hasTypeofGuard) continue;
    snapshotElementReads(
      binding,
      fn.scope,
      () => t.identifier(name),
      () => {},
    );
  }
}
