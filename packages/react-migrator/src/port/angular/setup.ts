// The body of a component with its JSX turned into what the template and the providers read
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Function as IFunction,
  Identifier,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { toArrayProps } from '../children-calls.ts';
import { refuse } from '../ledger.ts';
import { snapshotReads } from '../pair-reactivity.ts';
import type { componentShape } from '../vue-sfc/component.ts';
import { PORT_RUNTIME, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules, IPortRuntime } from '../vue-sfc/hooks.ts';
import type { IHandle } from '../vue-sfc/imperative-handle.ts';
import { projectRestQueries } from '../vue-sfc/whole-props.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { rootValues, usesValues } from './content.ts';
import type { IRoot } from './content.ts';
import type { IPropMember } from './prop-names.ts';
import { propSignals, settleBodyReads } from './prop-signals.ts';
import { registryLines } from './registry.ts';

// The base class of a component: one with no view takes none of a view's inputs
export const baseOf = (root: IRoot | null): IPortRuntime =>
  root ? PORT_RUNTIME.portedElement : PORT_RUNTIME.portedHeadless;

type ISetupParts = {
  input: ITsxComponentInput;
  shape: ReturnType<typeof componentShape>;
  root: IRoot | null;
  handle: IHandle | null;
  propsType: TSType;
  inputs: IPropMember[];
};

// What `setup` returns for the class, under this name: the methods a parent calls
export const HANDLE_SCOPE = 'handle';

// `Children.toArray<ReactElement<P>>(...)` becomes a read of the registry typed by `P`; false for
// any other call
function lowerChildrenCall(
  call: NodePath<CallExpression>,
  registry: string,
  rules: IHookRules,
): boolean {
  const params = toArrayProps(call, rules.react);
  if (params === null) return false;
  const elements = t.callExpression(t.identifier(PORT_RUNTIME.childElements), [
    t.callExpression(t.identifier(registry), []),
  ]);
  elements.typeParameters =
    params.length === 0 ? null : t.tsTypeParameterInstantiation(params);
  call.replaceWith(elements);
  return true;
}

// Reads of `children` as data become reads of the registry the class queries from its content
function lowerRegistryReads(
  fn: NodePath<IFunction>,
  childrenName: string,
  rules: IHookRules,
  registry: string,
): boolean {
  const references = fn.scope.getBinding(childrenName)?.referencePaths ?? [];
  let isRead = false;
  for (const reference of references) {
    const parent = reference.parentPath;
    if (
      parent?.isCallExpression() &&
      lowerChildrenCall(parent, registry, rules)
    ) {
      isRead = true;
      continue;
    }
    // Any other use is a hook's dependency list, which names the registry instead
    const isDependency =
      parent?.isArrayExpression() &&
      parent.parentPath?.isCallExpression() &&
      parent.key === 1;
    if (!isDependency) refuse('children used outside the content of the view');
    reference.replaceWith(t.identifier(registry));
  }
  if (isRead)
    rules.runtime.add(PORT_RUNTIME.childElements).add(PORT_RUNTIME.portedChild);
  return isRead;
}

// `setup` takes the inputs as one signal of partial props, and what the class queried of its
// children as a second one
function setupParams(
  inputs: string,
  propsType: TSType,
  registry: string | null,
  rules: IHookRules,
): Identifier[] {
  const signalOf = (name: string, held: TSType): Identifier => {
    const param = t.identifier(name);
    param.typeAnnotation = t.tsTypeAnnotation(
      rules.reactivity.derivedType(held),
    );
    return param;
  };
  const partial = t.tsTypeReference(
    t.identifier('Partial'),
    t.tsTypeParameterInstantiation([t.cloneNode(propsType)]),
  );
  const own = signalOf(inputs, partial);
  if (registry === null) return [own];
  const child = t.tsTypeReference(t.identifier(PORT_RUNTIME.portedChild));
  return [
    own,
    signalOf(registry, t.tsTypeOperator(t.tsArrayType(child), 'readonly')),
  ];
}

// The body as a `setup` function, which takes the inputs as one signal and returns the scope
export function moduleSetup({
  input,
  shape,
  root,
  handle,
  propsType,
  inputs,
}: ISetupParts) {
  const { props, body, returned } = shape;
  const { rules, fn } = input;
  const values = root ? rootValues(root, props.refName) : [];
  if (root && usesValues(root.content))
    rules.runtime.add(PORT_RUNTIME.shownValue);
  const scope = values.map(([name, value]) =>
    t.objectProperty(
      t.identifier(name),
      rules.reactivity.derive(t.arrowFunctionExpression([], value)),
    ),
  );
  const handed = handle
    ? [t.objectProperty(t.identifier(HANDLE_SCOPE), t.identifier(handle.name))]
    : [];
  returned.replaceWith(
    t.returnStatement(t.objectExpression([...scope, ...handed])),
  );
  fn.scope.crawl();
  if (props.restName !== null)
    projectRestQueries(fn, props.restName, propsType);
  const source = fn.scope.generateUid('inputs');
  const registry = fn.scope.generateUid('registered');
  const isRegistryRead =
    props.childrenName !== null &&
    lowerRegistryReads(fn, props.childrenName, rules, registry);
  const signals = propSignals({
    fn,
    props,
    source,
    rules,
    inputs,
    base: baseOf(root),
  });
  const params = setupParams(
    source,
    propsType,
    isRegistryRead ? registry : null,
    rules,
  );
  fn.node.params = params;
  fn.scope.crawl();
  body.unshiftContainer('body', signals.statements);
  if (body.node.extra?.requiresReader) {
    const check = t.memberExpression(
      t.identifier(PORT_RUNTIME.portedChild),
      t.identifier('requireReader'),
    );
    body.unshiftContainer(
      'body',
      t.expressionStatement(t.callExpression(check, [])),
    );
  }
  const reads = [
    ...signals.names,
    ...rewriteComponentHooks(body, rules),
    ...(isRegistryRead ? [registry] : []),
  ];
  settleBodyReads(fn, reads);
  snapshotReads(fn, reads);
  const statement = t.functionDeclaration(
    t.identifier(`setup${input.name}`),
    params,
    body.node,
  );
  return {
    statement,
    registry: registryLines(input.name, root === null, isRegistryRead),
  };
}
