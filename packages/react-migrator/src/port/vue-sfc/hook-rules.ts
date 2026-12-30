import type { NodePath } from '@babel/traverse';
import type {
  ArrayExpression,
  ArrayPattern,
  ArrowFunctionExpression,
  BlockStatement,
  CallExpression,
  Expression,
  LVal,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { isReanimatedHook } from '../reanimated-hooks.ts';
import { REACT_API, isHookName, reactCallName } from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { PORT_RUNTIME } from './runtime-names.ts';
import type { IPortRuntime, IVueApi } from './runtime-names.ts';

export type IStateParts = {
  pattern: ArrayPattern;
  value: string;
  setter: string | null;
  start: Expression[];
  // Its type names a type parameter, so a target cannot tell whether a value is a function
  isOpenType: boolean;
};
// `isReassigned`: the declaration the state lands in is written to, so it is a `let`
type IState = {
  id: LVal;
  init: Expression;
  setter: string | null;
  isReassigned?: boolean;
};

// How a target's reactivity spells what React hooks become
export type IReactivity = {
  // Reading what another scope handed over: a context, a custom hook's result
  read: (holder: Expression) => Expression;
  // A state or memo read where it is declared, also what its setter assigns to
  local: (holder: Expression) => Expression;
  state: (parts: IStateParts, call: CallExpression) => IState;
  derive: (getter: Expression) => Expression;
  // What a custom hook hands back, read by its caller through `read`
  box: (getter: ArrowFunctionExpression) => Expression;
  derivedType: (type: TSType) => TSType;
  // The type the target draws an element with, noted so the file imports it
  elementType: () => TSType;
  childType?: () => TSType;
  // The slot type a `children` prop takes where the target draws it as a slot
  childSlotType?: () => TSType;
  componentType?: (props: TSType) => TSType;
  // Каст `as FunctionComponent<P>` хост-компонента, чьи вызовы в разметке проверяются мягче
  componentCastType?: (props: TSType) => TSType;
  hostRefType?: (host: TSType) => TSType;
  // The adapter package a ref on a host tag takes its `IHostInstance` type from
  hostAdapter: string;
  // What a derived value of the given type holds, the reverse of `derivedType`
  valueType: (derived: TSType) => TSType;
  // Whether the target's context bridge can build a `Context.Consumer` component
  hasContextConsumer: boolean;
  // Whether `children` stays a prop of the type, where the others take it as a slot
  isChildrenProp: boolean;
  // Whether `Children` and `cloneElement` of React have a runtime over the target's elements
  isRefProp?: boolean;
  hasChildReads?: boolean;
  // Whether the children are read as the props of the components a class queries from its content
  hasChildRegistry?: boolean;
  // Whether `ReactElement<P>` stays `{ props: P }`, which the children's runtime reads and clones
  hasTypedElements?: boolean;
};

export type IHookRules = {
  react: IReactBindings;
  vueApis: Set<IVueApi>;
  runtime: Set<IPortRuntime>;
  reactivity: IReactivity;
};

// The members `createContextBridge` hands back, the ones a context port may name
export const BRIDGE_METHOD = {
  provide: 'provide',
  read: 'read',
  consumer: 'Consumer',
} as const;

const READ = BRIDGE_METHOD.read;

export const constDeclaration = (name: string, init: Expression): Statement =>
  t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(name), init),
  ]);

// A custom hook is a `use*` call React does not own; its port hands back a ref
export function customHookName(
  call: CallExpression,
  rules: IHookRules,
): string | null {
  if (isReanimatedHook(call)) return null;
  if (reactCallName(call, rules.react) !== null || !t.isIdentifier(call.callee))
    return null;
  const { name } = call.callee;
  // `useSlots` and the like are the framework's own, written by the port
  const isFrameworks = [...rules.vueApis].some(api => api === name);
  return isHookName(name) && !isFrameworks ? name : null;
}

export function hookNameOf(
  call: CallExpression,
  rules: IHookRules,
): string | null {
  const react = reactCallName(call, rules.react);
  if (react !== null) return isHookName(react) ? react : null;
  return customHookName(call, rules);
}

export function readContext(
  argument: CallExpression['arguments'][number] | undefined,
): Expression {
  if (!t.isIdentifier(argument))
    return refuse('useContext of something other than a name');
  return t.callExpression(t.memberExpression(argument, t.identifier(READ)), []);
}

export const EFFECT_HOOKS: ReadonlySet<string> = new Set([
  REACT_API.useEffect,
  REACT_API.useLayoutEffect,
]);

// The helper takes each dep as a getter, parsed apart so the walk over the statements stays flat
export function effectArguments(call: CallExpression): Expression[] {
  const [run, deps] = call.arguments;
  if (!t.isExpression(run)) return refuse('effect without a function argument');
  if (deps === undefined) return [run];
  if (!t.isExpression(deps))
    return refuse('effect deps that are no expression');
  if (!t.isArrayExpression(deps)) {
    // A list passed as a value holds what its caller read once
    const dependency = t.identifier('dependency');
    const getter = t.arrowFunctionExpression(
      [dependency],
      t.arrowFunctionExpression([], dependency),
    );
    const isComputed = false;
    return [
      run,
      t.optionalCallExpression(
        t.optionalMemberExpression(deps, t.identifier('map'), isComputed, true),
        [getter],
        false,
      ),
    ];
  }
  const getters = deps.elements.flatMap<ArrayExpression['elements'][number]>(
    dep => {
      if (t.isExpression(dep)) return [t.arrowFunctionExpression([], dep)];
      if (t.isSpreadElement(dep) && t.isExpression(dep.argument)) {
        const getter = t.arrowFunctionExpression(
          [t.identifier('dep')],
          t.arrowFunctionExpression([], t.identifier('dep')),
        );
        const mapped = t.callExpression(
          t.memberExpression(dep.argument, t.identifier('map')),
          [getter],
        );
        return [
          t.spreadElement(
            t.callExpression(t.arrowFunctionExpression([], mapped), []),
          ),
        ];
      }
      return refuse('effect dep that is no expression');
    },
  );
  return [run, t.arrayExpression(getters)];
}

// `useEffect(run, deps)` and `useLayoutEffect` call `runEffect(run, [() => dep])`, a copied helper
export function rewriteEffects(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): void {
  for (const statement of body
    .get('body')
    .filter(each => each.isExpressionStatement())) {
    const call = statement.node.expression;
    const hook = t.isCallExpression(call)
      ? (hookNameOf(call, rules) ?? '')
      : '';
    if (!t.isCallExpression(call)) continue;
    // A memo nobody reads is called for what it does, once, which is how a setup runs it
    if (hook === REACT_API.useMemo) {
      statement
        .get('expression')
        .replaceWith(t.callExpression(firstArgument(call, hook), []));
      continue;
    }
    if (!EFFECT_HOOKS.has(hook)) continue;
    const args = effectArguments(call);
    statement
      .get('expression')
      .replaceWith(t.callExpression(t.identifier(PORT_RUNTIME.effect), args));
    rules.runtime.add(PORT_RUNTIME.effect);
  }
}

export function firstArgument(call: CallExpression, hook: string): Expression {
  const [first] = call.arguments;
  return t.isExpression(first)
    ? first
    : refuse(`${hook} without a function argument`);
}
