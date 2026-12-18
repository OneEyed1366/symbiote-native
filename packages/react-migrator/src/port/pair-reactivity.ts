// The reactivity of a target whose state stays React's `[value, setter]` and is read by a call
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Function as IFunction,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { blockBody } from './vue-sfc/component.ts';
import { PORT_RUNTIME } from './vue-sfc/hooks.ts';
import type { IPortRuntime, IReactivity } from './vue-sfc/hooks.ts';

type IReadSites = Map<
  NodePath<IFunction>,
  Map<string, NodePath<CallExpression>[]>
>;

// Each read of a state inside a callback, by the callback it runs in; the component's own stay
function readSites(
  component: NodePath<IFunction>,
  names: ReadonlySet<string>,
): IReadSites {
  const sites: IReadSites = new Map();
  component.traverse({
    CallExpression(path) {
      const { callee } = path.node;
      if (
        !t.isIdentifier(callee) ||
        !names.has(callee.name) ||
        path.node.arguments.length > 0
      )
        return;
      const owner = path.getFunctionParent();
      const isComponentBinding =
        path.scope.getBinding(callee.name)?.scope === component.scope;
      if (owner === null || owner === component || !isComponentBinding) return;
      const byName =
        sites.get(owner) ?? new Map<string, NodePath<CallExpression>[]>();
      byName.set(callee.name, [...(byName.get(callee.name) ?? []), path]);
      sites.set(owner, byName);
    },
  });
  return sites;
}

// React reads a state once per render; a callback here reads it per call, which TypeScript does
// not narrow. A state a callback reads twice is read once into a local, as the render held it
export function snapshotReads(
  component: NodePath<IFunction>,
  names: readonly string[],
): void {
  for (const [owner, byName] of readSites(component, new Set(names))) {
    for (const [name, calls] of byName) {
      if (calls.length < 2) continue;
      const local = owner.scope.generateUid(name);
      for (const call of calls) call.replaceWith(t.identifier(local));
      const snapshot = t.variableDeclarator(
        t.identifier(local),
        t.callExpression(t.identifier(name), []),
      );
      blockBody(owner).unshiftContainer(
        'body',
        t.variableDeclaration('const', [snapshot]),
      );
    }
  }
}

// A state held by the copied `createState` helper, which hands React's `[value, setter]`
export function copiedStateCall(
  runtime: Set<IPortRuntime>,
  start: Expression[],
): CallExpression {
  runtime.add(PORT_RUNTIME.createState);
  return t.callExpression(t.identifier(PORT_RUNTIME.createState), start);
}

export type IPairDialect = Pick<
  IReactivity,
  'componentType' | 'hostRefType' | 'childType'
> & {
  stateCall: (start: Expression[], isOpenType: boolean) => CallExpression;
  derive: (getter: Expression) => Expression;
  // The type a derived value is read through, noted so the file imports it
  derivedTypeName: () => string;
  // The type the target draws an element with, noted so the file imports it
  elementType: () => TSType;
  hasContextConsumer: boolean;
  isChildrenProp: boolean;
  hostAdapter: string;
  hasChildRegistry?: boolean;
  hasChildReads?: boolean;
  hasTypedElements?: boolean;
};

export function pairReactivity({
  stateCall,
  derive,
  derivedTypeName,
  ...options
}: IPairDialect): IReactivity {
  const read = (holder: Expression): Expression => t.callExpression(holder, []);
  return {
    ...options,
    read,
    local: read,
    state: ({ pattern, start, isOpenType }, call) => {
      const init = stateCall(start, isOpenType);
      init.typeParameters = call.typeParameters ?? null;
      return { id: pattern, init, setter: null };
    },
    derive,
    box: derive,
    derivedType: type => {
      const name = t.identifier(derivedTypeName());
      return t.tsTypeReference(name, t.tsTypeParameterInstantiation([type]));
    },
    // Both a signal and an accessor are read by calling them
    valueType: derived =>
      t.tsTypeReference(
        t.identifier('ReturnType'),
        t.tsTypeParameterInstantiation([derived]),
      ),
  };
}
