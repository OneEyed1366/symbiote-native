// A function that returns a component (a HOC) as one returning a Svelte component function
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  FunctionDeclaration,
  ObjectMethod,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { defineText, factoryParts } from '../named-factory.ts';
import { PROPS } from '../react-shapes.ts';
import { retypeReact } from '../react-types.ts';
import { refuseLostRef, renderProps } from '../vue-sfc/factory.ts';
import { SVELTE_REF_NOTE } from './dialect.ts';
import { PORT_RUNTIME, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { SVELTE_API } from './reactivity.ts';
import type { ISvelteApi } from './reactivity.ts';

const INTERNALS = 'internals';

type IRenderProp = ReturnType<typeof renderProps>[number];

// A getter, so an attribute is read when the wrapped component reads it, as compiled markup does
function lazyMember(property: IRenderProp): ObjectMethod {
  if (
    !t.isObjectProperty(property) ||
    !t.isIdentifier(property.key) ||
    !t.isExpression(property.value)
  ) {
    return refuse('attribute of a component factory that is no named value');
  }
  const body = t.blockStatement([t.returnStatement(property.value)]);
  return t.objectMethod('get', property.key, [], body);
}

// Each spread is a source of its own and the attributes between two spreads are one object
function propSources(parts: IRenderProp[]): Expression[] {
  const sources: Expression[] = [];
  let members: ObjectMethod[] = [];
  const closeMembers = (): void => {
    if (members.length > 0) sources.push(t.objectExpression(members));
    members = [];
  };
  for (const part of parts) {
    if (!t.isSpreadElement(part)) {
      members.push(lazyMember(part));
      continue;
    }
    closeMembers();
    sources.push(part.argument);
  }
  closeMembers();
  return sources;
}

// `{...props} a={x}` as `mergeProps(props, { get a() { return x } })`, a later source winning
function propsArgument(parts: IRenderProp[], rules: IHookRules): Expression {
  const [first, ...others] = propSources(parts);
  return others.reduce<Expression>(
    (merged, next) => {
      rules.runtime.add(PORT_RUNTIME.mergeProps);
      return t.callExpression(t.identifier(PORT_RUNTIME.mergeProps), [
        merged,
        next,
      ]);
    },
    first ?? t.objectExpression([]),
  );
}

// A Svelte component is a function of `(internals, props)`, so the wrapper calls the wrapped one
export function portSvelteFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<ISvelteApi>,
) {
  const { wrapper, view, local } = factoryParts(fn, rules);
  const { returned, props, refName, body } = wrapper;
  if (local) {
    defineText(local, rules, { hasReactiveProps: true });
    return [SVELTE_REF_NOTE];
  }
  if (returned.parentPath.isVariableDeclarator())
    return refuse('unsupported assigned component factory');
  const { innerReturn, element, tagName, isIntrinsic } = view;
  if (isIntrinsic)
    return refuse(
      'a host element rendered by a component factory: no rule yet',
    );
  refuseLostRef(element, refName, props?.name ?? null);
  const internals = body.scope.generateUidIdentifier(INTERNALS);
  const forwarded = propsArgument(renderProps(element, refName), rules);
  innerReturn.replaceWith(
    t.returnStatement(
      t.callExpression(t.identifier(tagName), [internals, forwarded]),
    ),
  );
  rewriteComponentHooks(body, rules);
  const params = [internals, props ?? body.scope.generateUidIdentifier(PROPS)];
  returned.replaceWith(t.arrowFunctionExpression(params, body.node));
  retypeReact(fn, rules.react, () => {
    apis.add(SVELTE_API.component);
    return SVELTE_API.component;
  });
  return refName === null ? [] : [SVELTE_REF_NOTE];
}
