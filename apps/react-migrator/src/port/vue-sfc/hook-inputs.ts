import type { Node, VariableDeclarator } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isReanimatedHook } from '../reanimated-hooks.ts';

// The plain re-export beside a native wrapper needs a callable worklet
function forwardedInputs({ id, init }: VariableDeclarator): Set<number> {
  const indices = new Set<number>();
  if (!t.isIdentifier(id) || !t.isArrowFunctionExpression(init)) return indices;
  const { body, params } = init;
  if (!t.isCallExpression(body) || !isReanimatedHook(body)) return indices;
  const annotation = id.typeAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return indices;
  const query = annotation.typeAnnotation;
  if (!t.isTSTypeQuery(query) || !t.isIdentifier(query.exprName))
    return indices;
  if (!t.isIdentifier(body.callee, { name: query.exprName.name }))
    return indices;
  params.forEach((param, index) => {
    if (
      t.isIdentifier(param) &&
      t.isIdentifier(body.arguments[index], { name: param.name })
    )
      indices.add(index);
  });
  return indices;
}

const callbacks = new WeakMap<ReadonlySet<number>, Set<number>>();
export const inlineCallbacks = (positions: ReadonlySet<number>) =>
  callbacks.get(positions);

export class HookCallbacks {
  private wrappers = new Map<string, Set<number>>();
  private values = new Map<string, Set<number>>();

  declare(name: string, node: Node): void {
    const inputs = t.isVariableDeclarator(node)
      ? forwardedInputs(node)
      : new Set<number>();
    const prior = this.wrappers.get(name);
    if (prior) {
      for (const index of inputs) if (!prior.has(index)) inputs.delete(index);
    }
    this.wrappers.set(name, inputs);
  }

  argument(hook: string, index: number, node: Node): void {
    if (t.isArrowFunctionExpression(node) || t.isFunctionExpression(node))
      return;
    const values = this.values.get(hook) ?? new Set<number>();
    this.values.set(hook, values.add(index));
  }

  resolve(found: Map<string, Set<number>>): void {
    for (const [hook, inputs] of this.wrappers) {
      const positions = found.get(hook);
      if (!positions || !inputs.size) continue;
      for (const index of inputs) {
        if (this.values.get(hook)?.has(index) || !positions.delete(index))
          inputs.delete(index);
      }
      callbacks.set(positions, inputs);
    }
  }
}
