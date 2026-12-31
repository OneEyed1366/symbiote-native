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
import {
  importedType,
  optionalPropType,
  shorthandProperty,
} from '../codegen.ts';
import { factoryPrefixGetter } from '../factory-prefix.ts';
import { bindFactoryHandle } from '../factory-forwarded-handle.ts';
import { finishFactoryComponent, hasStringGuard } from '../solid/factory.ts';
import { PROPS, REACT_API, REACT_MODULE } from '../react-shapes.ts';
import { isDisplayNameBlock, unwrapComponent } from '../react-shapes.ts';
import { assignedComponent } from '../assigned-component.ts';
import { blockBody, soleReturn } from '../vue-sfc/component.ts';
import {
  factoryComponent,
  refuseLostRef,
  renderProps,
} from '../vue-sfc/factory.ts';
import { hasHook } from '../vue-sfc/nested-factory.ts';
import { customHookName, constDeclaration } from '../vue-sfc/hook-rules.ts';
import { SVELTE_REF_NOTE } from './dialect.ts';
import {
  buildProjectedCall,
  hasImperativeHandle,
  keepPropRefTypes,
  lowerImperativeHandles,
} from './factory-children.ts';
import { PORT_RUNTIME, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { SVELTE_API } from './reactivity.ts';
import type { ISvelteApi } from './reactivity.ts';

const INTERNALS = 'internals';
const REF_TYPE = 'Ref';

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
  const sources = propSources(parts).map(source =>
    t.isObjectExpression(source)
      ? source
      : t.arrowFunctionExpression([], source),
  );
  const [first, ...others] = sources;
  const initial =
    first && !t.isArrowFunctionExpression(first)
      ? first
      : t.objectExpression([]);
  if (first && t.isArrowFunctionExpression(first)) others.unshift(first);
  return others.reduce<Expression>((merged, next) => {
    rules.runtime.add(PORT_RUNTIME.mergeProps);
    return t.callExpression(t.identifier(PORT_RUNTIME.mergeProps), [
      merged,
      next,
    ]);
  }, initial);
}

function deriveHookInputs(
  wrapper: ReturnType<typeof factoryParts>['wrapper'],
  rules: IHookRules,
) {
  const { body, props } = wrapper;
  if (!props || !t.isIdentifier(props)) return rules;
  const firstHook = body.get('body').find(hasHook);
  if (!firstHook?.isVariableDeclaration()) return rules;
  const [initial] = firstHook.node.declarations;
  if (
    !t.isCallExpression(initial.init) ||
    customHookName(initial.init, rules) === null
  )
    return rules;
  const input = body.scope.generateUidIdentifier(PROPS);
  const { first, names, getter } = factoryPrefixGetter(
    body,
    props.name,
    input,
    hasHook,
  );
  if (first <= 0 || names.length === 0) return rules;
  const memo = t.callExpression(t.identifier(REACT_API.useMemo), [getter]);
  const split = t.variableDeclaration('const', [
    t.variableDeclarator(t.objectPattern(names.map(shorthandProperty)), memo),
  ]);
  body.node.body.splice(
    0,
    first,
    constDeclaration(input.name, t.identifier(props.name)),
    split,
  );
  const react = new Map(rules.react);
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  return { ...rules, react };
}

// Kept apart so `portSvelteFactory` stays readable: one branch per call shape
function forwardedCall(
  parts: ReturnType<typeof factoryParts>,
  internals: ReturnType<typeof t.identifier>,
  rules: IHookRules,
): { call: Expression; hasRef: boolean } {
  const { wrapper, view } = parts;
  const { returned, props, refName } = wrapper;
  const { element, tagName, isIntrinsic } = view;
  if (returned.parentPath.isVariableDeclarator())
    return refuse('unsupported assigned component factory');
  if (isIntrinsic)
    return refuse(
      'a host element rendered by a component factory: no rule yet',
    );
  refuseLostRef(element, refName, props?.name ?? null);
  const allowsLocalRef =
    refName !== null && hasImperativeHandle(wrapper.body, rules);
  const forwarded = propsArgument(
    renderProps(element, refName, allowsLocalRef),
    rules,
  );
  if (allowsLocalRef) lowerImperativeHandles(wrapper.body, rules);
  return {
    call: t.callExpression(t.identifier(tagName), [internals, forwarded]),
    hasRef: refName !== null,
  };
}

// A Svelte component is a function of `(internals, props)`, so the wrapper calls the wrapped one
function forwardHostBases(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): void {
  const [base] = fn.node.params;
  if (!t.isIdentifier(base) || !t.isTSTypeAnnotation(base.typeAnnotation))
    return;
  if (!hasStringGuard(fn, base.name) && fn.node.extra?.forwardsHost !== true)
    return;
  fn.node.extra = { ...fn.node.extra, forwardsHost: true };
  const stringBase = t.tsIntersectionType([
    t.tsStringKeyword(),
    optionalPropType('displayName', t.tsStringKeyword()),
  ]);
  base.typeAnnotation.typeAnnotation = t.tsUnionType([
    base.typeAnnotation.typeAnnotation,
    stringBase,
  ]);
  fn.scope.crawl();
  fn.traverse({
    CallExpression(path) {
      if (!t.isIdentifier(path.node.callee, { name: base.name })) return;
      if (path.scope.getBinding(base.name)?.scope !== fn.scope) return;
      path.node.arguments.unshift(t.identifier(base.name));
      path.node.callee = t.identifier(PORT_RUNTIME.nativeView);
      rules.runtime.add(PORT_RUNTIME.nativeView);
    },
  });
}

function isNullFactoryReturn(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): boolean {
  const argument = soleReturn(fn.get('body')).get('argument');
  if (!argument.isExpression()) return false;
  let candidate: NodePath<Expression> = argument;
  if (candidate.isIdentifier()) {
    const binding = fn.scope.getBinding(candidate.node.name);
    if (binding?.path.isVariableDeclarator()) {
      const init = binding.path.get('init');
      if (init.isExpression()) candidate = init;
    }
  }
  const inner = unwrapComponent(candidate, rules.react);
  if (inner === null) return false;
  return t.isNullLiteral(soleReturn(blockBody(inner)).node.argument);
}

function finishSvelteFactory(
  fn: NodePath<FunctionDeclaration>,
  wrapper: ReturnType<typeof factoryComponent>,
  {
    internals,
    rules,
    apis,
    hasRef,
  }: {
    internals: ReturnType<typeof t.identifier>;
    rules: IHookRules;
    apis: Set<ISvelteApi>;
    hasRef: boolean;
  },
) {
  const { returned, props, body } = wrapper;
  const params = [internals, props ?? body.scope.generateUidIdentifier(PROPS)];
  if (
    props &&
    t.isIdentifier(props) &&
    t.isTSTypeAnnotation(props.typeAnnotation)
  ) {
    internals.typeAnnotation = t.tsTypeAnnotation(
      importedType('svelte', 'ComponentInternals'),
    );
    fn.node.returnType = t.tsTypeAnnotation(
      importedType(
        'svelte',
        'Component',
        t.cloneNode(props.typeAnnotation.typeAnnotation),
      ),
    );
  }
  returned.replaceWith(t.arrowFunctionExpression(params, body.node));
  return finishFactoryComponent(fn, rules, apis, {
    componentApi: SVELTE_API.component,
    refNote: hasRef ? SVELTE_REF_NOTE : null,
    forwardHostBases,
  });
}

function portHeadlessFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<ISvelteApi>,
) {
  const wrapper = factoryComponent(fn, rules, argument =>
    assignedComponent(argument, fn),
  );
  const { body, refName } = wrapper;
  for (const step of fn.get('body').get('body'))
    if (isDisplayNameBlock(step.node)) step.remove();
  const hasHandle =
    hasImperativeHandle(body, rules) && lowerImperativeHandles(body, rules);
  const innerReturn = soleReturn(body);
  innerReturn.replaceWith(t.returnStatement(t.objectExpression([])));
  rewriteComponentHooks(body, rules);
  const internals = body.scope.generateUidIdentifier(INTERNALS);
  return finishSvelteFactory(fn, wrapper, {
    internals,
    rules,
    apis,
    hasRef: refName !== null || hasHandle,
  });
}

export function portSvelteFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<ISvelteApi>,
) {
  if (isNullFactoryReturn(fn, rules))
    return portHeadlessFactory(fn, rules, apis);
  const parts = factoryParts(fn, rules, { allowsChildren: true });
  const { wrapper, view, local } = parts;
  const { body } = wrapper;
  if (hasImperativeHandle(body, rules)) bindFactoryHandle(wrapper, rules);
  if (local) {
    defineText(local, rules, { hasReactiveProps: true });
    return [SVELTE_REF_NOTE];
  }
  const { innerReturn, element } = view;
  const internals = body.scope.generateUidIdentifier(INTERNALS);
  const projected =
    element.children.length > 0
      ? buildProjectedCall({
          parts,
          rules,
          internals,
          buildPropsArg: propsArgument,
        })
      : null;
  if (projected)
    keepPropRefTypes(wrapper, rules.react, arg =>
      importedType(REACT_MODULE, REF_TYPE, arg),
    );
  const { call, hasRef } = projected ?? forwardedCall(parts, internals, rules);
  // Returning the inner call leaks its contravariant legacy `$set` prop signature
  innerReturn.replaceWithMultiple([
    t.expressionStatement(call),
    t.returnStatement(t.objectExpression([])),
  ]);
  rewriteComponentHooks(
    body,
    projected ? deriveHookInputs(wrapper, rules) : rules,
  );
  return finishSvelteFactory(fn, wrapper, { internals, rules, apis, hasRef });
}
