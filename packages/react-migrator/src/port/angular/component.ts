// One React component over a native view as a `PortedElement` class, its body as `setup`
import type { NodePath } from '@babel/traverse';
import type { ReturnStatement } from '@babel/types';
import { conditionalRootFragment } from './conditional-root.ts';
import { babelTypes as t } from '../../source-graph.ts';
import { apiCall, printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { componentShape } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { typeHostRefs } from '../vue-sfc/host-refs.ts';
import { exposeCallbackMethod } from '../vue-sfc/callback-forwarding.ts';
import {
  rootHostRef,
  settleAngularForwardedHandle,
} from './forwarded-ref-below-root.ts';
import {
  TAG_KIND,
  hasRefAttribute,
  refNameOf,
  soleChild,
} from '../vue-sfc/template.ts';
import { isHostTag } from '../vue-sfc/template-attributes.ts';
import {
  providerValue,
  typeHandlers,
  withViewChoices,
} from '../vue-tsx/component.ts';
import type { ITsxComponentInput, ITsxPort } from '../vue-tsx/component.ts';
import {
  contentNotes,
  contentOf,
  extractAngularChildPartition,
  fragmentContent,
  inlineScopedChildren,
  isDynamicPropTag,
  lowerAngularChildrenLocals,
  lowerBodyRenderHelpers,
  projectionsIn,
  viewKindOf,
  viewNameOf,
} from './content.ts';
import type { IAngularPartition, IRoot } from './content.ts';
import { componentInputs, declaredInputs } from './prop-names.ts';
import {
  angularApisOf,
  exportedSelectorsOf,
  inputPropHelper,
  portedClass,
} from './ported-class.ts';
import { ANGULAR_API, type IAngularApi } from './reactivity.ts';
import { baseOf, moduleSetup } from './setup.ts';
import { projectSpreadChildren } from './spread-children.ts';

export const ANGULAR_REF_NOTE =
  'a caller reaches the native view as `nativeElement` of the component';

const CONST_KIND = 'const' as const;

function rootSource(
  returned: NodePath<ReturnStatement>,
  input: ITsxComponentInput,
  props: IProps,
  partition?: IAngularPartition | null,
) {
  const isLocalTag = (tag: ReturnType<typeof input.tagOf>) => {
    if (!('name' in tag) || tag.isView) return false;
    const path = returned.scope.getBinding(tag.name)?.path;
    if (!path?.isVariableDeclarator()) return false;
    if (!path.scope.path.isProgram()) return true;
    // Module-level `let`/`var` bindings (e.g. lazy `require`) are undefined when the decorator runs
    const decl = path.parentPath.node;
    return t.isVariableDeclaration(decl) && decl.kind !== CONST_KIND;
  };
  return {
    props,
    tagOf: input.tagOf,
    nativePropsOf: input.nativePropsOf,
    isLocalTag,
    tally: { count: 0 },
    partition,
  };
}

// Kept apart so `nativeRootOf` stays readable: one branch per root shape
function providerRoot(
  element: Parameters<typeof soleChild>[0] &
    Parameters<typeof providerValue>[0],
  context: string,
  {
    returned,
    input,
    props,
    partition,
  }: {
    returned: NodePath<ReturnStatement>;
    input: ITsxComponentInput;
    props: IProps;
    partition?: IAngularPartition | null;
  },
): IRoot {
  const child = soleChild(element);
  let root: IRoot;
  if (t.isJSXElement(child)) {
    root = nativeRootOf({ returned, input, props, element: child, partition });
  } else if (child === null && element.children.length > 0) {
    const fragment = t.jsxFragment(
      t.jsxOpeningFragment(),
      t.jsxClosingFragment(),
      element.children,
    );
    const content = fragmentContent(
      fragment,
      rootSource(returned, input, props, partition),
    );
    if (content.parts.length === 0)
      return refuse('Provider without a single view');
    root = { view: null, content };
  } else {
    return refuse('Provider without a single view');
  }
  const value = providerValue(element);
  const { content } = root;
  if (content.template) return refuse('nested root providers');
  if (!content.isProjected && !content.parts.length) return root;
  // Projected children need the provider's injector, so create them from a template
  content.isProjected = false;
  content.template = { condition: null, provided: [{ context, value }] };
  return root;
}

type INativeRootOptions = {
  returned: NodePath<ReturnStatement>;
  input: ITsxComponentInput;
  props: IProps;
  element?: ReturnStatement['argument'];
  partition?: IAngularPartition | null;
};

// Keep portal recognition apart so `nativeRootOf` has one branch per root shape
function portalArguments(
  element: INativeRootOptions['element'],
  returned: NodePath<ReturnStatement>,
) {
  if (!t.isCallExpression(element) || !t.isIdentifier(element.callee))
    return null;
  const binding = returned.scope.getBinding(element.callee.name)?.path;
  if (!binding?.isImportSpecifier()) return null;
  if (!t.isIdentifier(binding.node.imported, { name: 'createPortal' }))
    return null;
  const declaration = binding.parentPath;
  if (
    !declaration.isImportDeclaration() ||
    declaration.node.source.value !== 'react-dom'
  )
    return null;
  const [inner, container] = element.arguments;
  if (
    element.arguments.length !== 2 ||
    !t.isExpression(inner) ||
    !t.isExpression(container)
  )
    return null;
  return { inner, container };
}
function nativeRootOf({
  returned,
  input,
  props,
  element = returned.node.argument,
  partition,
}: INativeRootOptions): IRoot {
  const source = rootSource(returned, input, props, partition);
  if (t.isJSXFragment(element)) {
    return { view: null, content: fragmentContent(element, source) };
  }
  const branches = conditionalRootFragment(element);
  if (branches !== null) {
    const content = fragmentContent(branches.fragment, source);
    if (branches.isPair) {
      const [, elsePart] = content.parts;
      if (typeof elsePart === 'object' && 'content' in elsePart) {
        elsePart.condition = null;
        elsePart.isElse = true;
      }
    }
    return { view: null, content };
  }
  const portal = portalArguments(element, returned);
  if (portal) {
    returned.insertBefore(
      t.expressionStatement(t.unaryExpression('void', portal.container)),
    );
    return nativeRootOf({
      returned,
      input,
      props,
      element: portal.inner,
      partition,
    });
  }
  if (!t.isJSXElement(element))
    return refuse('component renders no single element');
  const tag = input.tagOf(element.openingElement.name);
  if (tag.kind === TAG_KIND.provider) {
    return providerRoot(element, tag.context, {
      returned,
      input,
      props,
      partition,
    });
  }
  return elementRoot(element, tag, source);
}

const INNER_REF_PROP = 'innerRef';

function forwardsInnerRef(
  element: Parameters<typeof contentOf>[0],
  tag: ReturnType<ITsxComponentInput['tagOf']>,
  refName: string | null,
): boolean {
  if (refName === null || isHostTag(tag)) return false;
  return element.openingElement.attributes.some(attr => {
    if (
      !t.isJSXAttribute(attr) ||
      !t.isJSXIdentifier(attr.name, { name: INNER_REF_PROP }) ||
      !t.isJSXExpressionContainer(attr.value)
    )
      return false;
    let value = attr.value.expression;
    while (
      t.isTSAsExpression(value) ||
      t.isTSSatisfiesExpression(value) ||
      t.isTSNonNullExpression(value)
    ) {
      value = value.expression;
    }
    return t.isIdentifier(value, { name: refName });
  });
}

// Resolve the forwarded ref only after unwrapping the provider
function elementRoot(
  element: Parameters<typeof contentOf>[0],
  tag: ReturnType<ITsxComponentInput['tagOf']>,
  source: ReturnType<typeof rootSource>,
): IRoot {
  const { props } = source;
  const hasInnerRef = forwardsInnerRef(element, tag, props.refName);
  const isRefLost =
    props.refName !== null && !hasRefAttribute(element) && !hasInnerRef;
  if (isRefLost) refuse('a forwarded ref the native view does not take');
  if (source.isLocalTag(tag) || isDynamicPropTag(tag, props)) {
    const fragment = t.jsxFragment(
      t.jsxOpeningFragment(),
      t.jsxClosingFragment(),
      [element],
    );
    return { view: null, content: fragmentContent(fragment, source) };
  }
  const { name } = element.openingElement;
  const propsAlias = t.isJSXIdentifier(name)
    ? source.nativePropsOf(name.name)
    : null;
  if (propsAlias !== null) typeHandlers(element, propsAlias);
  const content = contentOf(element, source);
  if (projectionsIn(content) > 1)
    refuse('children projected in more than one place');
  // The forwarded ref is the class's own, so only another name is a ref the view hands out
  const viewName =
    viewNameOf(tag) ?? refuse('Angular renders only a native view yet');
  const named = refNameOf(element);
  const ref = named === props.refName ? null : named;
  return {
    view: { element, viewName, ...viewKindOf(tag, content), ref },
    content,
  };
}

function callbackHandle(
  shape: ReturnType<typeof componentShape>,
  input: ITsxComponentInput,
  apis: Set<IAngularApi>,
) {
  const attachedRoot = rootHostRef(shape.returned, input.tagOf);
  if (!attachedRoot) return null;
  return exposeCallbackMethod(shape, {
    rules: input.rules,
    attachedRoot,
    handOut() {
      apis.add(ANGULAR_API.destroyRef);
      const lifetime = apiCall(apis, ANGULAR_API.inject, [
        t.identifier(ANGULAR_API.destroyRef),
      ]);
      const onDestroy = t.memberExpression(lifetime, t.identifier('onDestroy'));
      const detach = t.callExpression(t.identifier(attachedRoot), [
        t.nullLiteral(),
      ]);
      const cleanup = t.arrowFunctionExpression([], detach);
      return [t.expressionStatement(t.callExpression(onDestroy, [cleanup]))];
    },
  });
}

// `handOn` omits `children` from generated copies before `setup` can check the callee
function restoreCallChildren(fn: ITsxComponentInput['fn'], props: IProps) {
  const { childrenName, restName } = props;
  if (childrenName === null || restName === null) return;
  const references = fn.scope.getBinding(restName)?.referencePaths ?? [];
  for (const reference of references) {
    const spread = reference.parentPath;
    if (!spread?.isSpreadElement() || spread.node.loc != null) continue;
    const copy = spread.parentPath;
    if (
      !copy.isObjectExpression() ||
      copy.node.extra?.fromWholeProps !== true ||
      !copy.parentPath.isCallExpression()
    )
      continue;
    copy.node.properties.push(
      t.objectProperty(t.identifier('children'), t.identifier(childrenName)),
    );
  }
}

function keepForwardedInnerRef(
  root: IRoot | null,
  input: ITsxComponentInput,
  props: IProps,
  inputs: { name: string; isRequired: boolean }[],
) {
  const { view } = root ?? {};
  const { refName } = props;
  if (!view || refName === null) return;
  const tag = input.tagOf(view.element.openingElement.name);
  if (!forwardsInnerRef(view.element, tag, refName)) return;
  props.names.push('ref');
  props.kept.push(t.objectProperty(t.identifier('ref'), t.identifier(refName)));
  inputs.push({ name: 'ref', isRequired: false });
  props.refName = null;
}

function resolveComponentRoot(
  shape: ReturnType<typeof componentShape>,
  input: ITsxComponentInput,
): IRoot | null {
  if (shape.isHeadless) return null;
  const partition = extractAngularChildPartition(shape.body, input.rules);
  const root = nativeRootOf({
    returned: shape.returned,
    input,
    props: shape.props,
    partition,
  });
  if (partition) {
    root.partition = partition;
    partition.removeMemo();
  }
  return root;
}

function assembleAngularPort(
  setupArgs: Parameters<typeof moduleSetup>[0],
  apis: Set<IAngularApi>,
): ITsxPort {
  const { input, shape, root, handle, propsType, inputs } = setupArgs;
  const { statement: setup, registry } = moduleSetup(setupArgs);
  const members = declaredInputs(inputs, root !== null);
  const parts = {
    name: input.name,
    selectors: exportedSelectorsOf(input.fn, input.name),
    root,
    handle,
    propsType: printCode(propsType),
    inputs: members,
    registry,
    setupTypeArgs: t.isTSTypeParameterDeclaration(setup.typeParameters)
      ? setup.typeParameters.params.map(param => param.name)
      : [],
  };
  for (const each of [baseOf(root), ...registry.runtime])
    input.rules.runtime.add(each);
  for (const api of angularApisOf(root, members.length > 0, registry))
    apis.add(api);
  const notes = shape.props.refName === null ? [] : [ANGULAR_REF_NOTE];
  if (root !== null) notes.push(...contentNotes(root));
  const component = portedClass(parts);
  if (setup.typeParameters)
    component.typeParameters = t.cloneNode(setup.typeParameters);
  const helpers =
    members.length > 0 ? [inputPropHelper(input.name), setup] : [setup];
  return { component, helpers, notes };
}

export function portAngularComponent(
  site: ITsxComponentInput,
  apis: Set<IAngularApi>,
): ITsxPort {
  const input = withViewChoices(site, true);
  const shape = componentShape(input.fn);
  projectSpreadChildren(shape.returned, shape.props.childrenName);
  restoreCallChildren(input.fn, shape.props);
  lowerAngularChildrenLocals(input.fn);
  inlineScopedChildren(shape, input.rules.react);
  lowerBodyRenderHelpers(input.fn, input.tagOf, input.rules, true);
  // The handle takes the forwarded ref, so it is declared before the root is asked to carry it
  const target = { rules: input.rules, handOut: () => [], isKept: true };
  const handle =
    settleAngularForwardedHandle(shape, input, target) ??
    callbackHandle(shape, input, apis);
  const { propsType, inputs } = componentInputs(input, shape.props);
  if (!shape.isHeadless) typeHostRefs(shape.body, shape.returned, input);
  const root = resolveComponentRoot(shape, input);
  keepForwardedInnerRef(root, input, shape.props, inputs);
  return assembleAngularPort(
    { input, shape, root, handle, propsType, inputs },
    apis,
  );
}
