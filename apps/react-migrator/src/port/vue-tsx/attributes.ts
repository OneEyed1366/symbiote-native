import { parse, parseExpression } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Function as IFunction,
  JSXAttribute,
  JSXElement,
  JSXSpreadAttribute,
  ReturnStatement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { handlerEventType, printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { isFunctionValue, PROPS } from '../react-shapes.ts';
import { vueComponentRef } from '../vue-local-ref.ts';
import { componentRefBinder, isHookResult } from '../vue-sfc/component-ref.ts';
import {
  boundName,
  isSpreadBelowRoot,
  type IProps,
} from '../vue-sfc/component.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { carryLocalRef, takeAttributes } from '../vue-sfc/host-refs.ts';
import {
  PORT_RUNTIME,
  VUE_API,
  type IPortRuntime,
  type IVueApi,
} from '../vue-sfc/runtime-names.ts';
import {
  attributeValue,
  isRefAttribute,
  TAG_KIND,
  takeExplicitChildren,
  type ITag,
} from '../vue-sfc/template.ts';

type IAttributes = {
  fn: NodePath<IFunction>;
  localRefs: ReadonlySet<string>;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
  runtime: Set<IPortRuntime>;
  vueApis: Set<IVueApi>;
  defaultSlot: () => Expression;
};

export function dropForwardedRef(
  path: NodePath<JSXAttribute>,
  refName: string | null,
): void {
  if (!isRefAttribute(path.node)) return;
  const { value } = path.node;
  // A string is Vue's template ref, which stays
  if (t.isStringLiteral(value)) return;
  const ref = t.isJSXExpressionContainer(value) ? value.expression : null;
  if (!t.isIdentifier(ref, { name: refName ?? undefined }))
    refuse('a ref other than the forwarded one');
  path.remove();
}

function appendJsxChild(element: JSXElement, child: Expression): void {
  element.children.push(t.jsxExpressionContainer(child));
  if (element.closingElement !== null && element.closingElement !== undefined)
    return;
  element.openingElement.selfClosing = false;
  element.closingElement = t.jsxClosingElement(
    t.cloneNode(element.openingElement.name),
  );
}

export function moveChildren({ node }: NodePath<JSXElement>): void {
  const children = takeExplicitChildren(node);
  if (children !== null) appendJsxChild(node, children);
}

function bindHandlelessRef(input: {
  path: NodePath<JSXAttribute>;
  tag: ITag;
  value: Expression;
  returned: NodePath<ReturnStatement>;
  refs: Parameters<typeof vueComponentRef>[0];
  runtime: Set<IPortRuntime>;
}): Expression | null {
  const { path, tag, value, returned, refs, runtime } = input;
  const isHandleless = tag.kind === TAG_KIND.component && !tag.hasHandle;
  if (!isHandleless) return vueComponentRef(refs, tag, value);
  if (t.isIdentifier(value) && refs.propNames.has(value.name)) {
    const key = refs.hoist(
      returned.scope.generateUid('bindRoot'),
      componentRefBinder(),
    );
    return t.callExpression(t.identifier(key), [value]);
  }
  const bound = vueComponentRef(refs, tag, value);
  if (bound !== null) return bound;
  if (!isHookResult(path, value)) return null;
  runtime.add(PORT_RUNTIME.committedRef);
  const key = refs.hoist(
    returned.scope.generateUid('bindRoot'),
    componentRefBinder(true),
  );
  return t.callExpression(t.identifier(key), [value]);
}

function refPropTypeOf(type: TSType | null): TSType | null {
  if (!type) return null;
  if (t.isTSIntersectionType(type)) {
    for (const part of type.types) {
      const found = refPropTypeOf(part);
      if (found) return found;
    }
    return null;
  }
  if (!t.isTSTypeLiteral(type)) return null;
  for (const member of type.members) {
    if (
      t.isTSPropertySignature(member) &&
      t.isIdentifier(member.key, { name: 'ref' }) &&
      member.typeAnnotation
    ) {
      return member.typeAnnotation.typeAnnotation;
    }
  }
  return null;
}

function forwardedRefSetup(slot: string, sync: string, refType: string) {
  return parse(
    [
      `const ${slot} = ${VUE_API.shallowRef}<${refType}>(undefined);`,
      `const ${sync} = (() => {`,
      `  const instance = ${VUE_API.getCurrentInstance}();`,
      `  const noop = () => {};`,
      `  const seen = new WeakMap<object, unknown>();`,
      `  return () => {`,
      `    const vnodeRef = instance?.vnode.ref;`,
      `    const raw = Array.isArray(vnodeRef) ? vnodeRef[vnodeRef.length - 1] : vnodeRef;`,
      `    if (raw && typeof raw === 'object' && 'current' in raw && !('r' in raw)) {`,
      `      Reflect.set(${slot}, 'value', raw);`,
      `      return;`,
      `    }`,
      `    if (!raw || typeof raw !== 'object' || !('r' in raw)) {`,
      `      ${slot}.value = undefined;`,
      `      return;`,
      `    }`,
      `    const current: unknown = Reflect.get(raw, 'r');`,
      `    if (current === noop) {`,
      `      Reflect.set(${slot}, 'value', seen.get(raw));`,
      `      return;`,
      `    }`,
      `    if (typeof current !== 'function' && !(typeof current === 'object' && current !== null && 'current' in current)) {`,
      `      ${slot}.value = undefined;`,
      `      return;`,
      `    }`,
      `    seen.set(raw, current);`,
      `    Reflect.set(raw, 'r', noop);`,
      `    Reflect.set(${slot}, 'value', current);`,
      `  };`,
      `})();`,
      `${sync}();`,
      `${VUE_API.onBeforeUpdate}(${sync});`,
    ].join('\n'),
    { sourceType: 'module', plugins: ['typescript'] },
  ).program.body;
}

function forwardedRefReader(
  returned: NodePath<ReturnStatement>,
  fn: NodePath<IFunction>,
  vueApis: Set<IVueApi>,
): () => Expression {
  let slot: string | null = null;
  return () => {
    if (slot === null) {
      slot = returned.scope.generateUid('forwardedRef');
      const sync = returned.scope.generateUid('syncRef');
      const [first] = fn.node.params;
      const declared =
        t.isObjectPattern(first) && t.isTSTypeAnnotation(first.typeAnnotation)
          ? refPropTypeOf(first.typeAnnotation.typeAnnotation)
          : null;
      const refType = declared
        ? `${printCode(declared)} | undefined`
        : 'unknown';
      vueApis.add(VUE_API.shallowRef);
      vueApis.add(VUE_API.getCurrentInstance);
      vueApis.add(VUE_API.onBeforeUpdate);
      returned.insertBefore(forwardedRefSetup(slot, sync, refType));
    }
    return parseExpression(`${slot}.value`, { plugins: ['typescript'] });
  };
}

function makeRefSite(
  returned: NodePath<ReturnStatement>,
  props: IProps,
  localRefs: ReadonlySet<string>,
  runtime: IAttributes['runtime'],
) {
  const propNames = new Set(
    props.kept.flatMap(each =>
      t.isObjectProperty(each) ? [boundName(each)] : [],
    ),
  );
  return {
    body: returned.scope.path,
    localRefs,
    propNames,
    runtime,
    hoist(name: string, binder = componentRefBinder()) {
      runtime.add(PORT_RUNTIME.hostInstance);
      const binding = t.variableDeclarator(t.identifier(name), binder);
      returned.insertBefore(t.variableDeclaration('const', [binding]));
      return name;
    },
  };
}

// Kept apart so `refVisitor` stays readable: handles only the `ref` binder lookup
function refVisitor(
  returned: NodePath<ReturnStatement>,
  props: IProps,
  { fn, localRefs, tagOf, runtime, vueApis }: IAttributes,
) {
  const readForwardedRef = forwardedRefReader(returned, fn, vueApis);
  const bound = new WeakSet<JSXAttribute>();
  return (path: NodePath<JSXAttribute>) => {
    if (bound.has(path.node)) return;
    const value = attributeValue(path.node);
    if (!isRefAttribute(path.node)) {
      if (
        props.refName !== null &&
        t.isIdentifier(value, { name: props.refName }) &&
        path.scope.getBinding(props.refName)?.scope === fn.scope
      ) {
        bound.add(path.node);
        path.node.value = t.jsxExpressionContainer(readForwardedRef());
      }
      return;
    }
    if (carryLocalRef(path, localRefs, tagOf, { guard: runtime })) return;
    const parent = path.parentPath;
    const bind =
      parent.isJSXOpeningElement() && value !== null
        ? bindHandlelessRef({
            path,
            tag: tagOf(parent.node.name),
            value,
            returned,
            refs: makeRefSite(returned, props, localRefs, runtime),
            runtime,
          })
        : null;
    if (bind !== null) {
      bound.add(path.node);
      path.node.value = t.jsxExpressionContainer(bind);
      return;
    }
    dropForwardedRef(path, props.refName);
  };
}

// Capitalized root components need explicit spread attributes so required props stay typed
function spreadsOnRootComponent(
  root: ReturnStatement['argument'],
  restName: string | null,
): boolean {
  if (restName === null || !t.isJSXElement(root)) return false;
  const { name, attributes } = root.openingElement;
  if (!t.isJSXIdentifier(name) || !/^[A-Z]/.test(name.name)) return false;
  return attributes.some(
    attr =>
      t.isJSXSpreadAttribute(attr) &&
      t.isIdentifier(attr.argument, { name: restName }),
  );
}

export function jsxAttributes(
  returned: NodePath<ReturnStatement>,
  props: IProps,
  input: IAttributes,
) {
  const root = returned.node.argument;
  const scope = returned.parentPath.node;
  // Class rest would shadow the setup parameter `props`
  const spreadName =
    props.restName === PROPS
      ? returned.scope.generateUid('attrs')
      : props.restName;
  const rest =
    props.restName &&
    props.restName !== PROPS &&
    returned.scope.getBinding(props.restName);
  const isRead =
    rest &&
    rest.referencePaths.some(ref => !ref.parentPath?.isJSXSpreadAttribute());
  const isBelow =
    t.isExpression(root) && isSpreadBelowRoot(root, props.restName, scope);
  const attrsName =
    isBelow || isRead || spreadsOnRootComponent(root, props.restName)
      ? spreadName
      : null;
  const visitors = {
    JSXAttribute: refVisitor(returned, props, input),
    JSXSpreadAttribute(path: NodePath<JSXSpreadAttribute>) {
      if (
        !t.isIdentifier(path.node.argument, {
          name: props.restName ?? undefined,
        })
      )
        return;
      const element = path.parentPath.parentPath?.node;
      if (
        props.childrenName === null &&
        t.isJSXElement(element) &&
        element.children.length === 0
      ) {
        appendJsxChild(element, input.defaultSlot());
      }
      if (attrsName === null) path.remove();
      else path.node.argument = t.identifier(attrsName);
    },
  };
  return { attrsName, visitors };
}

export function tagNameOf(element: JSXElement): string {
  const { name } = element.openingElement;
  return t.isJSXIdentifier(name) ? name.name : '';
}

function childExpressions(children: JSXElement['children']): Expression[] {
  return children.flatMap((child): Expression[] => {
    if (t.isJSXText(child))
      return child.value.trim() === ''
        ? []
        : [t.stringLiteral(child.value.trim())];
    if (!t.isJSXExpressionContainer(child))
      return t.isJSXSpreadChild(child) ? [child.expression] : [child];
    return t.isJSXEmptyExpression(child.expression) ? [] : [child.expression];
  });
}

export function typeHandlers(
  element: JSXElement,
  props: string | TSType,
): void {
  for (const attribute of element.openingElement.attributes) {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name))
      continue;
    if (isRefAttribute(attribute)) continue;
    const value = t.isJSXExpressionContainer(attribute.value)
      ? attribute.value.expression
      : null;
    const [param] = isFunctionValue(value) ? value.params : [];
    if (!t.isIdentifier(param) || param.typeAnnotation) continue;
    param.typeAnnotation = t.tsTypeAnnotation(
      handlerEventType(props, attribute.name.name),
    );
  }
}

export function nativeCall(
  path: NodePath<JSXElement>,
  input: {
    nativePropsOf: (local: string) => string | null;
    rules: { vueApis: Set<IVueApi> };
  },
): void {
  const { node } = path;
  const local = t.identifier(tagNameOf(node));
  const propsAlias = input.nativePropsOf(local.name);
  if (propsAlias !== null) typeHandlers(node, propsAlias);
  const children = t.arrayExpression(childExpressions(node.children));
  const { rest, taken } = takeAttributes(
    node,
    each => isRefAttribute(each) && isFunctionValue(attributeValue(each)),
  );
  const refs = taken.flatMap(each => {
    const value = attributeValue(each);
    return value === null ? [] : [t.objectProperty(t.identifier('ref'), value)];
  });
  const bag = t.objectExpression([...renderProps(rest, null), ...refs]);
  const call = t.callExpression(t.identifier(VUE_API.h), [
    local,
    bag,
    children,
  ]);
  input.rules.vueApis.add(VUE_API.h);
  const isJsxChild =
    path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
  path.replaceWith(isJsxChild ? t.jsxExpressionContainer(call) : call);
}
