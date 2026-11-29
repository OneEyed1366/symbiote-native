// The reactivity of a target whose state stays React's `[value, setter]` and is read by a call
import type { NodePath } from '@babel/traverse';
import type { CallExpression, Expression, Function as IFunction } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { blockBody } from './vue-sfc/component.ts';
import type { IReactivity } from './vue-sfc/hooks.ts';

type IReadSites = Map<NodePath<IFunction>, Map<string, NodePath<CallExpression>[]>>;

// Each read of a state inside a callback, by the callback it runs in; the component's own stay
function readSites(component: NodePath<IFunction>, names: ReadonlySet<string>): IReadSites {
  const sites: IReadSites = new Map();
  component.traverse({
    CallExpression(path) {
      const { callee } = path.node;
      if (!t.isIdentifier(callee) || !names.has(callee.name) || path.node.arguments.length > 0) return;
      const owner = path.getFunctionParent();
      const isComponentBinding = path.scope.getBinding(callee.name)?.scope === component.scope;
      if (owner === null || owner === component || !isComponentBinding) return;
      const byName = sites.get(owner) ?? new Map<string, NodePath<CallExpression>[]>();
      byName.set(callee.name, [...(byName.get(callee.name) ?? []), path]);
      sites.set(owner, byName);
    },
  });
  return sites;
}

// React reads a state once per render; a callback here reads it per call, which TypeScript does
// not narrow. A state a callback reads twice is read once into a local, as the render held it
export function snapshotReads(component: NodePath<IFunction>, names: readonly string[]): void {
  for (const [owner, byName] of readSites(component, new Set(names))) {
    for (const [name, calls] of byName) {
      if (calls.length < 2) continue;
      const local = owner.scope.generateUid(name);
      for (const call of calls) call.replaceWith(t.identifier(local));
      const snapshot = t.variableDeclarator(t.identifier(local), t.callExpression(t.identifier(name), []));
      blockBody(owner).unshiftContainer('body', t.variableDeclaration('const', [snapshot]));
    }
  }
}

export type IPairDialect = {
  stateCall: (start: Expression[]) => CallExpression;
  derive: (getter: Expression) => Expression;
  // The type a derived value is read through, noted so the file imports it
  derivedTypeName: () => string;
  hasEffectHelper: boolean;
  hasContextConsumer: boolean;
};

export function pairReactivity(dialect: IPairDialect): IReactivity {
  const read = (holder: Expression): Expression => t.callExpression(holder, []);
  return {
    read,
    local: read,
    state: ({ pattern, start }, call) => {
      const init = dialect.stateCall(start);
      init.typeParameters = call.typeParameters ?? null;
      return { id: pattern, init, setter: null };
    },
    derive: dialect.derive,
    box: dialect.derive,
    hasEffectHelper: dialect.hasEffectHelper,
    hasContextConsumer: dialect.hasContextConsumer,
    derivedType: (type) => {
      const name = t.identifier(dialect.derivedTypeName());
      return t.tsTypeReference(name, t.tsTypeParameterInstantiation([type]));
    },
  };
}
