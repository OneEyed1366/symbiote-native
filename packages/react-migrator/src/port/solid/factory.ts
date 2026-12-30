import type { NodePath } from '@babel/traverse';
import type {
  FunctionDeclaration,
  Identifier,
  JSXElement,
  Node,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { assignedComponent } from '../assigned-component.ts';
import type { IFactoryPrinter } from '../api-run.ts';
import { optionalPropType } from '../codegen.ts';
import { bindFactoryHandle } from '../factory-forwarded-handle.ts';
import { refuse } from '../ledger.ts';
import { retypeReact } from '../react-types.ts';
import { factoryComponent, refuseLostRef } from '../vue-sfc/factory.ts';
import { PORT_RUNTIME, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { dropForwardedRef } from '../vue-tsx/component.ts';
import {
  hasImperativeHandle,
  lowerImperativeHandles,
} from '../svelte/factory-children.ts';
import { isLocalRef } from '../vue-sfc/nested-factory.ts';
import { attributeValue, isRefAttribute } from '../vue-sfc/template.ts';
import { SOLID_REF_NOTE } from './component.ts';
import {
  localRefCallback,
  portSolidProjectedFactory,
} from './factory-children.ts';
import { portFactoryComponents } from './factory-components.ts';
import { includesStringArm } from './animated-component-base.ts';
import { SOLID_API } from './reactivity.ts';
import type { ISolidApi } from './reactivity.ts';

function printWrapper(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<ISolidApi>,
  source?: IFactoryPrinter,
) {
  const wrapper = factoryComponent(
    fn,
    rules,
    argument => assignedComponent(argument, fn),
    { allowsDestructured: true },
  );
  const { returned, inner, props, refName, body } = wrapper;
  if (t.isIdentifier(props)) {
    const projected = portSolidProjectedFactory(fn, rules, apis);
    if (projected) {
      returned.replaceWith(projected.component);
      return projected.hasRef;
    }
    inner.traverse({
      JSXElement: path => refuseLostRef(path.node, refName, props.name),
    });
  }
  if (source && portFactoryComponents(fn, wrapper, rules, source))
    return refName !== null;
  if (t.isObjectPattern(props))
    return refuse('factory props destructured: no rule yet');
  const hasHandle = hasImperativeHandle(body, rules);
  if (hasHandle && t.isIdentifier(props)) bindFactoryHandle(wrapper, rules);
  inner.traverse({
    JSXAttribute(path) {
      if (hasHandle && isRefAttribute(path.node)) {
        const value = attributeValue(path.node);
        if (t.isIdentifier(value) && isLocalRef(value.name, body, rules)) {
          path.node.value = t.jsxExpressionContainer(
            localRefCallback(value, body),
          );
          return;
        }
      }
      dropForwardedRef(path, refName);
    },
  });
  const handled = hasHandle && lowerImperativeHandles(body, rules);
  rewriteComponentHooks(body, rules);
  returned.replaceWith(
    t.arrowFunctionExpression(props ? [props] : [], body.node),
  );
  return refName !== null || handled;
}

function readsDisplayName(
  fn: NodePath<FunctionDeclaration>,
  name: string,
): boolean {
  const binding = fn.scope.getBinding(name);
  if (!binding) return false;
  return binding.referencePaths.some(ref => {
    const parent = ref.parentPath;
    if (
      !parent ||
      (!parent.isMemberExpression() && !parent.isOptionalMemberExpression())
    )
      return false;
    return (
      parent.node.object === ref.node &&
      !parent.node.computed &&
      t.isIdentifier(parent.node.property, { name: 'displayName' })
    );
  });
}

// Solid's `Component<P>` has no `displayName`, so keep it optional when the factory reads it
export function keepComponentDisplayName(
  fn: NodePath<FunctionDeclaration>,
): void {
  fn.scope.crawl();
  for (const param of fn.node.params) {
    if (!t.isIdentifier(param) || !t.isTSTypeAnnotation(param.typeAnnotation))
      continue;
    const type = param.typeAnnotation.typeAnnotation;
    if (
      !t.isTSTypeReference(type) ||
      !t.isIdentifier(type.typeName, { name: SOLID_API.component })
    )
      continue;
    if (!readsDisplayName(fn, param.name)) continue;
    param.typeAnnotation.typeAnnotation = t.tsIntersectionType([
      type,
      optionalPropType('displayName', t.tsStringKeyword()),
    ]);
  }
}

function isTypeofStringEquality(
  left: Node,
  right: Node,
  name: string,
): boolean {
  return (
    t.isUnaryExpression(left, { operator: 'typeof' }) &&
    t.isIdentifier(left.argument, { name }) &&
    t.isStringLiteral(right, { value: 'string' })
  );
}

export function hasStringGuard(
  fn: NodePath<FunctionDeclaration>,
  name: string,
): boolean {
  return someNode(
    fn.node.body,
    node =>
      t.isBinaryExpression(node) &&
      (node.operator === '===' || node.operator === '==') &&
      (isTypeofStringEquality(node.left, node.right, name) ||
        isTypeofStringEquality(node.right, node.left, name)),
  );
}

// `<Component>` compiles to `createComponent`, which throws on tag strings
function renderStringBasesWithNativeView(
  fn: NodePath<FunctionDeclaration>,
  param: Identifier,
  rules: IHookRules,
): void {
  const { name } = param;
  fn.scope.crawl();
  const sites: NodePath<JSXElement>[] = [];
  fn.traverse({
    JSXElement(path) {
      if (!t.isJSXIdentifier(path.node.openingElement.name, { name })) return;
      if (path.scope.getBinding(name)?.scope !== fn.scope) return;
      sites.push(path);
    },
  });
  if (sites.length === 0) return;
  rules.runtime.add(PORT_RUNTIME.nativeView);
  for (const site of sites.reverse()) {
    const host = t.cloneNode(site.node, true);
    host.openingElement.name = t.jsxIdentifier(PORT_RUNTIME.nativeView);
    if (host.closingElement)
      host.closingElement.name = t.jsxIdentifier(PORT_RUNTIME.nativeView);
    host.openingElement.attributes.unshift(
      t.jsxAttribute(
        t.jsxIdentifier('view'),
        t.jsxExpressionContainer(t.identifier(name)),
      ),
    );
    const choice = t.conditionalExpression(
      t.binaryExpression(
        '===',
        t.unaryExpression('typeof', t.identifier(name)),
        t.stringLiteral('string'),
      ),
      host,
      site.node,
    );
    if (site.parentPath.isJSXElement() || site.parentPath.isJSXFragment())
      site.replaceWith(t.jsxExpressionContainer(choice));
    else site.replaceWith(choice);
  }
}

// Marks `forwardsHost` so `forwardsDefaultHost` and call-site tag lowering match
function forwardHostBases(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): void {
  const [first] = fn.node.params;
  if (!t.isIdentifier(first)) return;
  const forwards =
    fn.node.extra?.forwardsHost === true ||
    first.extra?.forwardsHost === true ||
    hasStringGuard(fn, first.name);
  if (!forwards || !t.isTSTypeAnnotation(first.typeAnnotation)) return;
  fn.node.extra = { ...fn.node.extra, forwardsHost: true };
  // `string` alone has no `displayName` key, so intersect it with an optional one
  const current = first.typeAnnotation.typeAnnotation;
  if (!includesStringArm(current)) {
    const stringBase = t.tsIntersectionType([
      t.tsStringKeyword(),
      optionalPropType('displayName', t.tsStringKeyword()),
    ]);
    first.typeAnnotation.typeAnnotation = t.tsUnionType([current, stringBase]);
  }
  renderStringBasesWithNativeView(fn, first, rules);
}

export function finishFactoryComponent<Api extends string>(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<Api>,
  target: {
    componentApi: Api;
    refNote: string | null;
    forwardHostBases: (
      fn: NodePath<FunctionDeclaration>,
      rules: IHookRules,
    ) => void;
  },
): string[] {
  retypeReact(fn, rules.react, () => {
    apis.add(target.componentApi);
    return target.componentApi;
  });
  keepComponentDisplayName(fn);
  target.forwardHostBases(fn, rules);
  return target.refNote === null ? [] : [target.refNote];
}

export function portSolidFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<ISolidApi>,
  source?: IFactoryPrinter,
) {
  const hasRef = printWrapper(fn, rules, apis, source);
  return finishFactoryComponent(fn, rules, apis, {
    componentApi: SOLID_API.component,
    refNote: hasRef ? SOLID_REF_NOTE : null,
    forwardHostBases,
  });
}
