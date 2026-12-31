import { parseExpression } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  FunctionDeclaration,
  Identifier,
  JSXElement,
  Statement,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t, parseSource } from '../../source-graph.ts';
import { shorthandProperty } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import type { factoryParts } from '../named-factory.ts';
import { isDisplayNameBlock, isHookName, REACT_API } from '../react-shapes.ts';
import { retypeReact } from '../react-types.ts';
import {
  isLocalRef,
  nativeHostRefs,
  typeNestedHostRef,
} from './nested-host-refs.ts';
export { isLocalRef } from './nested-host-refs.ts';
import { noInheritAttrs, VUE_REF_NOTE } from './component.ts';
import { nestedElementProps } from './nested-element-props.ts';
import { genericRestStatements } from './nested-rest-props.ts';
import {
  exposeLocalHostWrapper,
  exposeWrappedHost,
  exposesLocalHost,
  wrapScrollFactory,
} from './nested-host-expose.ts';
import {
  UNSUPPORTED_CHILDREN as UNSUPPORTED,
  wrappedChild,
} from '../factory-children-helpers.ts';
import {
  constDeclaration,
  hookNameOf,
  PORT_RUNTIME,
  rewriteComponentHooks,
  VUE_API,
  VUE_RUNTIME,
  type IHookRules,
} from './hooks.ts';
import { refNameOf } from './template.ts';

type IParts = ReturnType<typeof factoryParts>;

export function takeDestructuredRef(
  child: JSXElement,
  { props, body }: IParts['wrapper'],
  rules?: IHookRules,
): { forwarded: string | null; local: string | null } {
  const name = refNameOf(child);
  if (child.openingElement.attributes.length !== (name ? 2 : 1))
    return refuse(UNSUPPORTED);
  if (!name) return { forwarded: null, local: null };
  if (rules && isLocalRef(name, body, rules))
    return { forwarded: null, local: name };
  const declaration = body.scope.getBinding(name)?.path;
  if (
    !declaration?.isVariableDeclarator() ||
    !t.isIdentifier(declaration.node.init, { name: props?.name })
  )
    return refuse('a ref other than the forwarded one');
  const pattern = declaration.node.id;
  if (!t.isObjectPattern(pattern)) return refuse(UNSUPPORTED);
  const index = pattern.properties.findIndex(
    prop =>
      t.isObjectProperty(prop) &&
      !prop.computed &&
      t.isIdentifier(prop.key, { name: 'ref' }) &&
      t.isIdentifier(prop.value, { name }),
  );
  if (index < 0 || body.scope.getBinding(name)?.references !== 1)
    return refuse(UNSUPPORTED);
  pattern.properties.splice(index, 1);
  return { forwarded: name, local: null };
}

function exposedProxy(target: Identifier) {
  const id = target.name;
  return parseExpression(
    `new Proxy({}, {
      get(_target, prop) {
        const current = ${id};
        if (!current) return undefined;
        const value = Reflect.get(current, prop, current);
        return typeof value === 'function' ? value.bind(current) : value;
      },
      has(_target, prop) { return ${id} ? prop in ${id} : false; },
      ownKeys() { return ${id} ? Reflect.ownKeys(${id}) : []; },
      getOwnPropertyDescriptor(_target, prop) {
        return ${id} ? Reflect.getOwnPropertyDescriptor(${id}, prop) : undefined;
      },
    })`,
  );
}

// Exposes a stable Proxy over the result of `useImperativeHandle(props.ref, factory)`
function takeImperativeHandle(
  { body, props }: IParts['wrapper'],
  context: Identifier,
  rules: IHookRules,
): Identifier | null {
  const isHandle = (step: NodePath<Statement>) =>
    step.isExpressionStatement() &&
    t.isCallExpression(step.node.expression) &&
    hookNameOf(step.node.expression, rules) === REACT_API.useImperativeHandle;
  const statement = body.get('body').find(isHandle);
  if (!statement?.isExpressionStatement()) return null;
  const call = statement.node.expression;
  if (!t.isCallExpression(call) || !props) return null;
  const refArg = call.arguments[0];
  if (
    !t.isMemberExpression(refArg, { computed: false }) ||
    !t.isIdentifier(refArg.object, { name: props.name }) ||
    !t.isIdentifier(refArg.property, { name: 'ref' })
  )
    return refuse('a ref other than the forwarded one');
  const factory = call.arguments[1];
  if (!t.isArrowFunctionExpression(factory) && !t.isFunctionExpression(factory))
    return refuse(UNSUPPORTED);
  const make = body.scope.generateUidIdentifier('makeHandle');
  const target = body.scope.generateUidIdentifier('exposed');
  const update = t.assignmentExpression(
    '=',
    target,
    t.callExpression(make, []),
  );
  const expose = t.expressionStatement(
    t.callExpression(t.memberExpression(context, t.identifier('expose')), [
      exposedProxy(target),
    ]),
  );
  const held = t.cloneNode(target);
  const result = t.tsTypeReference(
    t.identifier('ReturnType'),
    t.tsTypeParameterInstantiation([t.tsTypeQuery(t.cloneNode(make))]),
  );
  held.typeAnnotation = t.tsTypeAnnotation(
    t.tsUnionType([result, t.tsNullKeyword()]),
  );
  const sync = body.scope.generateUidIdentifier('syncHandle');
  rules.vueApis.add(VUE_API.onMounted);
  statement.replaceWithMultiple([
    constDeclaration(make.name, factory),
    t.variableDeclaration('let', [t.variableDeclarator(held, t.nullLiteral())]),
    constDeclaration(sync.name, t.arrowFunctionExpression([], update)),
    t.expressionStatement(
      t.callExpression(t.identifier(VUE_API.onMounted), [sync]),
    ),
    expose,
  ]);
  return sync;
}

export function hasHook(step: NodePath<Statement>) {
  let found = false;
  step.traverse({
    CallExpression(call) {
      const { callee } = call.node;
      const name = t.isMemberExpression(callee) ? callee.property : callee;
      if (t.isIdentifier(name) && isHookName(name.name)) found = true;
    },
  });
  return found;
}

// The prop split runs on updates, while hooks stay in `setup`
function deriveInputs(
  { body }: IParts['wrapper'],
  props: Identifier,
  context: Identifier,
) {
  const steps = body.get('body');
  const first = steps.findIndex(
    step => step.isReturnStatement() || hasHook(step),
  );
  const prefix = steps
    .slice(0, first)
    .flatMap(step => genericRestStatements(step.node, props) ?? [step.node]);
  const attrs = t.memberExpression(context, t.identifier('attrs'));
  // Vue consumes `ref` before `attrs` reaches the wrapper
  const type = props.typeAnnotation;
  if (t.isTSTypeAnnotation(type)) {
    const annotation = type.typeAnnotation;
    const members = t.isTSIntersectionType(annotation)
      ? annotation.types
      : [annotation];
    for (const member of members) {
      if (!t.isTSTypeLiteral(member)) continue;
      member.members = member.members.filter(
        field =>
          !(
            t.isTSPropertySignature(field) &&
            !field.computed &&
            t.isIdentifier(field.key, { name: 'ref' })
          ),
      );
    }
  }
  const input = t.isTSTypeAnnotation(type)
    ? t.tsAsExpression(attrs, type.typeAnnotation)
    : attrs;
  const names = prefix.flatMap(step =>
    Object.keys(t.getBindingIdentifiers(step)),
  );
  const getter = t.arrowFunctionExpression(
    [],
    t.blockStatement([
      constDeclaration(props.name, input),
      ...prefix,
      t.returnStatement(t.objectExpression(names.map(shorthandProperty))),
    ]),
  );
  const memo = t.callExpression(t.identifier(REACT_API.useMemo), [getter]);
  const split = t.variableDeclarator(
    t.objectPattern(names.map(shorthandProperty)),
    memo,
  );
  body.node.body.splice(0, first, t.variableDeclaration('const', [split]));
  body.scope.crawl();
  if (body.scope.getBinding(props.name)?.referenced) return refuse(UNSUPPORTED);
}

// Register the synthetic `useMemo` only inside this wrapper
function defineWrapper(
  { body, returned }: IParts['wrapper'],
  context: Identifier,
  rules: IHookRules,
  wrapperPropsType: TSTypeAnnotation | null,
) {
  const react = new Map(rules.react);
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  rewriteComponentHooks(body, { ...rules, react });
  const propsParam = body.scope.generateUidIdentifier('props');
  if (wrapperPropsType !== null) {
    propsParam.typeAnnotation = wrapperPropsType;
    context.typeAnnotation = t.tsTypeAnnotation(
      t.tsImportType(
        t.stringLiteral(VUE_RUNTIME),
        t.identifier('SetupContext'),
      ),
    );
    const setupFn = t.arrowFunctionExpression([propsParam, context], body.node);
    const options = t.objectExpression([noInheritAttrs()]);
    returned.replaceWith(
      t.callExpression(t.identifier(VUE_API.defineComponent), [
        setupFn,
        options,
      ]),
    );
    return;
  }
  const setup = t.objectMethod(
    'method',
    t.identifier('setup'),
    [propsParam, context],
    body.node,
  );
  const options = t.objectExpression([noInheritAttrs(), setup]);
  returned.replaceWith(
    t.callExpression(t.identifier(VUE_API.defineComponent), [options]),
  );
}

function allowHostTag(fn: FunctionDeclaration, tag: string) {
  if (!fn.extra?.forwardsHost) return;
  const param = fn.params.find(item => t.isIdentifier(item, { name: tag }));
  const annotation = t.isIdentifier(param) ? param.typeAnnotation : null;
  if (!t.isTSTypeAnnotation(annotation)) return;
  const type = annotation.typeAnnotation;
  const isVueComponent =
    t.isTSTypeReference(type) &&
    t.isIdentifier(type.typeName, { name: VUE_API.component });
  if (isVueComponent)
    annotation.typeAnnotation = t.tsUnionType([type, t.tsStringKeyword()]);
}

export function assertNestedWrapper(parts: IParts) {
  const { wrapper, view } = parts;
  const { body, props, returned } = wrapper;
  if (!props || wrapper.refName || !returned.parentPath.isVariableDeclarator())
    return refuse(UNSUPPORTED);
  return { wrapper, view, body, props };
}

type INestedRender = {
  child: JSXElement;
  tag: string;
  detectorElement: JSXElement;
  detectorTag: string;
  outerRender: Identifier | null;
  childRef: ReturnType<typeof takeDestructuredRef>;
  detectorRef: string | null;
  nativeRefs: ReadonlySet<string>;
  context: Identifier;
  syncHandle: Identifier | null;
};

function conditionalRender(
  body: NodePath<BlockStatement>,
  name: string,
): Identifier | null {
  const binding = body.scope.getBinding(name)?.path;
  if (
    !binding?.isVariableDeclarator() ||
    !t.isConditionalExpression(binding.node.init)
  )
    return null;
  const program = body.scope.getProgramParent().path;
  if (!program.isProgram()) return null;
  const render = program.scope.generateUidIdentifier('renderConditional');
  const source = `
    function ${render.name}<P extends Record<string, unknown>>(
      component: (new (props: NoInfer<P>) => import('${VUE_RUNTIME}').ComponentPublicInstance) | import('${VUE_RUNTIME}').FunctionalComponent<NoInfer<P>>,
      props: P,
      children: () => import('${VUE_RUNTIME}').VNodeChild
    ): import('${VUE_RUNTIME}').VNode;
    function ${render.name}(component: import('${VUE_RUNTIME}').Component, props: Record<string, unknown>, children: () => import('${VUE_RUNTIME}').VNodeChild) {
      return h(component, props, children);
    }
  `;
  program.unshiftContainer(
    'body',
    parseSource(source, 'conditional-render.ts').program.body,
  );
  return render;
}

// Kept out of `portNestedFactory` so its vocabulary stays small
function buildNestedRender(input: INestedRender) {
  const inner = t.callExpression(t.identifier(VUE_API.h), [
    t.identifier(input.tag),
    t.objectExpression(
      nestedElementProps(input.child, {
        forwardedRef: input.childRef.forwarded,
        localRef: input.childRef.local,
        nativeRefs: input.nativeRefs,
        onAssign: input.syncHandle,
      }),
    ),
    t.memberExpression(input.context, t.identifier('slots')),
  ]);
  const outer = t.callExpression(input.outerRender ?? t.identifier(VUE_API.h), [
    t.identifier(input.detectorTag),
    t.objectExpression(
      nestedElementProps(input.detectorElement, {
        forwardedRef: null,
        localRef: input.detectorRef,
        nativeRefs: input.nativeRefs,
        onAssign: input.syncHandle,
      }),
    ),
    t.arrowFunctionExpression([], inner),
  ]);
  return { inner, outer };
}

// Kept apart so the wrapper reads as render setup, then runtime registration
function finishNestedFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  input: {
    tag: string;
    localRefs: (string | null)[];
  },
): void {
  const { tag, localRefs } = input;
  for (const api of [VUE_API.h, VUE_API.defineComponent, VUE_API.component])
    rules.vueApis.add(api);
  if (localRefs.some(each => each !== null))
    rules.runtime.add(PORT_RUNTIME.hostInstance);
  retypeReact(fn, rules.react, () => VUE_API.component);
  allowHostTag(fn.node, tag);
}

export function portNestedFactory(
  fn: NodePath<FunctionDeclaration>,
  parts: IParts,
  rules: IHookRules,
) {
  const { wrapper, view, body, props } = assertNestedWrapper(parts);
  const { child, tag } = wrappedChild(parts, { allowsOuterRef: true });
  const childRef = takeDestructuredRef(child, wrapper, rules);
  const nativeRefs = nativeHostRefs(body, rules, [
    childRef.local,
    refNameOf(view.element),
  ]);
  const detectorName = refNameOf(view.element);
  if (detectorName && !isLocalRef(detectorName, body, rules))
    return refuse('a ref other than the forwarded one');
  const context = body.scope.generateUidIdentifier('context');
  const isLocalHost = exposesLocalHost(
    body,
    rules,
    childRef.local,
    detectorName,
  );
  const syncHandle = takeImperativeHandle(wrapper, context, rules);
  const { inner, outer } = buildNestedRender({
    child,
    tag,
    detectorElement: view.element,
    detectorTag: view.tagName,
    outerRender: conditionalRender(body, view.tagName),
    childRef,
    detectorRef: detectorName,
    nativeRefs,
    context,
    syncHandle,
  });
  view.innerReturn.replaceWith(
    t.returnStatement(t.arrowFunctionExpression([], outer)),
  );
  deriveInputs(wrapper, props, context);
  if (childRef.forwarded && !syncHandle)
    exposeWrappedHost(fn, body, context, inner);
  else if (isLocalHost && syncHandle) exposeLocalHostWrapper(fn, inner);
  wrapScrollFactory(fn, inner, context);
  const wrapperPropsType = t.isTSTypeAnnotation(props.typeAnnotation)
    ? t.cloneNode(props.typeAnnotation, true)
    : null;
  for (const name of [childRef.local, detectorName])
    typeNestedHostRef(body, rules, name);
  defineWrapper(wrapper, context, rules, wrapperPropsType);
  for (const step of fn.get('body').get('body'))
    if (isDisplayNameBlock(step.node)) step.remove();
  finishNestedFactory(fn, rules, {
    tag,
    localRefs: [...nativeRefs],
  });
  return childRef.forwarded || syncHandle ? [VUE_REF_NOTE] : [];
}
