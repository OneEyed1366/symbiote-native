import { parseExpression } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Expression,
  Function as IFunction,
  FunctionExpression,
  JSXAttribute,
  Node,
  ReturnStatement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API, unwrapCasts } from '../react-shapes.ts';
import { isHookResult } from '../vue-sfc/component-ref.ts';
import type { IProps } from '../vue-sfc/indexed-props.ts';
import { nativeRefCleanup } from '../vue-sfc/host-refs.ts';
import {
  PORT_RUNTIME,
  customHookName,
  hookNameOf,
  replaceReads,
} from '../vue-sfc/hooks.ts';
import {
  isHostTag,
  isRefAttribute,
  spreadsName,
  TAG_KIND,
} from '../vue-sfc/template.ts';
import { dropForwardedRef } from '../vue-tsx/attributes.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { SOLID_API, type ISolidApi } from './reactivity.ts';

function forwardedRefLocal(expression: Expression): string | null {
  const bare = unwrapCasts(expression);
  if (t.isIdentifier(bare)) return bare.name;
  if (t.isLogicalExpression(bare, { operator: '??' })) {
    const right = unwrapCasts(bare.right);
    if (t.isNullLiteral(right) || t.isIdentifier(right, { name: 'undefined' }))
      return forwardedRefLocal(bare.left);
  }
  return null;
}

// Only rest of all props carries `ref`; `{ ref, ...rest }` leaves `ref` out of `rest`
export function forwardRefAttribute(
  path: NodePath<JSXAttribute>,
  props: IProps,
  forwarded: () => Expression,
): boolean {
  const element = path.parentPath.parentPath?.node;
  const isCarried =
    props.refName === null &&
    t.isJSXElement(element) &&
    spreadsName(element, props.restName);
  const { value } = path.node;
  const ref = t.isJSXExpressionContainer(value) ? value.expression : null;
  const isForwarded =
    isRefAttribute(path.node) &&
    props.refName !== null &&
    ref !== null &&
    t.isExpression(ref) &&
    forwardedRefLocal(ref) === props.refName;
  if (isCarried || !isForwarded || props.refName === null) {
    dropForwardedRef(path, props.refName);
    return false;
  }
  path.node.value = t.jsxExpressionContainer(forwarded());
  return true;
}

export function dynamicRefType(
  fn: NodePath<IFunction>,
  names: string[],
  returned: ReturnStatement,
): TSType | null {
  const root = returned.argument;
  if (!t.isJSXElement(root) || !t.isJSXIdentifier(root.openingElement.name))
    return null;
  if (!names.includes(root.openingElement.name.name)) return null;
  const wrapper = fn.parentPath.node;
  const handle = t.isCallExpression(wrapper)
    ? wrapper.typeParameters?.params[0]
    : undefined;
  return handle ? t.tsUnionType([handle, t.tsNullKeyword()]) : null;
}

// The local box must be filled before layout effects, with cleanup in the host's owner
export function forwardMergedRef(
  path: NodePath<JSXAttribute>,
  forwarded: Expression,
  apis: Set<ISolidApi>,
): void {
  const { value } = path.node;
  const callback = t.isJSXExpressionContainer(value) ? value.expression : null;
  if (
    !t.isArrowFunctionExpression(callback) ||
    !t.isBlockStatement(callback.body)
  )
    return;
  const assignment = callback.body.body[0];
  if (
    !t.isExpressionStatement(assignment) ||
    !t.isAssignmentExpression(assignment.expression)
  )
    return;
  const parent = path.scope.generateUidIdentifier('parentRef');
  const node = t.identifier('node');
  const forward = t.optionalCallExpression(parent, [node], true);
  const current = assignment.expression.left;
  if (!t.isMemberExpression(current)) return;
  const cleanupBody = nativeRefCleanup(current.object, node);
  const release = t.optionalCallExpression(
    t.cloneNode(parent),
    [t.nullLiteral()],
    true,
  );
  cleanupBody.body.push(t.expressionStatement(release));
  const cleanup = t.arrowFunctionExpression([], cleanupBody);
  apis.add(SOLID_API.onCleanup);
  callback.body.body.splice(
    1,
    0,
    t.variableDeclaration('const', [
      t.variableDeclarator(t.cloneNode(parent), forwarded),
    ]),
    t.expressionStatement(forward),
    t.expressionStatement(
      t.callExpression(t.identifier(SOLID_API.onCleanup), [cleanup]),
    ),
  );
}

function hookRefBinder(cleanup: string): Expression {
  return parseExpression(
    `(() => {
      let release: (() => void) | undefined;
      let attached: unknown;
      let current: unknown;
      const apply = (ref: unknown, node: unknown) => {
        if (node === current && ref === attached) return;
        release?.();
        release = undefined;
        current = node;
        attached = ref;
        if (node === null || node === undefined || typeof ref !== 'function') return;
        const result: unknown = Reflect.apply(ref, undefined, [node]);
        release = () => {
          if (typeof result === 'function') result();
          else Reflect.apply(ref, undefined, [null]);
        };
      };
      return (ref: unknown) => (node: unknown) => {
        apply(ref, node);
        ${cleanup}(() => {
          if (current === node && attached === ref) apply(undefined, undefined);
        });
      };
    })()`,
    { plugins: ['typescript'] },
  );
}

export function refAttributeTarget(
  path: NodePath<JSXAttribute>,
  input: ITsxComponentInput,
) {
  if (!isRefAttribute(path.node)) return null;
  const { value } = path.node;
  if (!t.isJSXExpressionContainer(value) || !t.isIdentifier(value.expression))
    return null;
  const opening = path.parentPath.node;
  if (!t.isJSXOpeningElement(opening)) return null;
  return { ref: value.expression, tag: input.tagOf(opening.name) };
}

// Kept apart so `JSXAttribute` stays readable: checks one callback initializer shape
function isCallbackInitializer(
  declared: Node,
  rules: ITsxComponentInput['rules'],
): boolean {
  if (t.isFunctionDeclaration(declared)) return true;
  if (!t.isVariableDeclarator(declared) || !t.isIdentifier(declared.id))
    return false;
  return (
    t.isFunction(declared.init) ||
    (t.isCallExpression(declared.init) &&
      hookNameOf(declared.init, rules) === REACT_API.useCallback)
  );
}

function isLocalFunctionRef(
  expression: Expression | null | undefined,
  body: Node[],
): boolean {
  if (t.isFunction(expression)) return true;
  if (!t.isIdentifier(expression)) return false;
  for (const statement of body) {
    if (
      t.isFunctionDeclaration(statement) &&
      statement.id?.name === expression.name
    ) {
      return true;
    }
    if (!t.isVariableDeclaration(statement)) continue;
    const found = statement.declarations.find(each =>
      t.isIdentifier(each.id, { name: expression.name }),
    );
    if (found !== undefined) return t.isFunction(found.init);
  }
  return false;
}

function isMemoizedCallbackRef(
  declared: Node,
  rules: ITsxComponentInput['rules'],
): boolean {
  if (!t.isVariableDeclarator(declared) || !t.isIdentifier(declared.id))
    return false;
  if (!t.isCallExpression(declared.init)) return false;
  const hook = hookNameOf(declared.init, rules);
  if (hook !== REACT_API.useMemo) return false;
  const [factory] = declared.init.arguments;
  if (!t.isArrowFunctionExpression(factory) && !t.isFunctionExpression(factory))
    return false;
  const { body } = factory;
  if (!t.isBlockStatement(body)) return t.isFunction(body);
  const returns = body.body.filter(statement => t.isReturnStatement(statement));
  return (
    returns.length > 0 &&
    returns.every(statement =>
      isLocalFunctionRef(statement.argument, body.body),
    )
  );
}

function isMemoFactoryForRef(
  reference: NodePath,
  rules: ITsxComponentInput['rules'],
): NodePath<ArrowFunctionExpression | FunctionExpression> | null {
  const call = reference.findParent(
    parent =>
      parent.isCallExpression() &&
      hookNameOf(parent.node, rules) === REACT_API.useMemo,
  );
  if (!call?.isCallExpression()) return null;
  const factory = call.get('arguments.0');
  if (
    !Array.isArray(factory) &&
    (factory.isArrowFunctionExpression() || factory.isFunctionExpression())
  ) {
    return factory;
  }
  return null;
}

// Captures `ref` at the top of `useMemo` so Solid tracks prop changes per callback
export function rewriteRefPropReads(
  fn: NodePath<IFunction>,
  refName: string | null,
  rules: ITsxComponentInput['rules'],
  forwarded: () => Expression,
): boolean {
  if (refName === null) return false;
  const binding = fn.scope.getBinding(refName);
  if (!binding?.referenced) return false;
  const captured = new Set<Node>();
  for (const reference of binding.referencePaths) {
    const factory = isMemoFactoryForRef(reference, rules);
    if (factory === null || captured.has(factory.node)) continue;
    captured.add(factory.node);
    const { body } = factory.node;
    if (!t.isBlockStatement(body)) continue;
    body.body.unshift(
      t.variableDeclaration('const', [
        t.variableDeclarator(t.identifier(refName), forwarded()),
      ]),
    );
  }
  if (captured.size > 0) fn.scope.crawl();
  adaptHookRefArguments(
    fn.scope.getBinding(refName)?.referencePaths ?? [],
    rules,
    forwarded,
  );
  fn.scope.crawl();
  if (fn.scope.getBinding(refName)?.referenced) {
    replaceReads(fn.scope, refName, forwarded);
  }
  return true;
}

function adaptHookRefArguments(
  references: NodePath[],
  rules: ITsxComponentInput['rules'],
  forwarded: () => Expression,
): void {
  for (const reference of references) {
    const call = reference.parentPath;
    if (!call?.isCallExpression() || reference.listKey !== 'arguments')
      continue;
    if (customHookName(call.node, rules) === null) continue;
    rules.runtime.add(PORT_RUNTIME.forwardHostRefProp);
    const callback = t.callExpression(
      t.identifier(PORT_RUNTIME.forwardHostRefProp),
      [forwarded(), t.booleanLiteral(true)],
    );
    reference.replaceWith(t.logicalExpression('??', callback, t.nullLiteral()));
  }
}

function bindHostMemoRef(
  path: NodePath<JSXAttribute>,
  ref: Expression,
  declared: Node | null,
  input: ITsxComponentInput,
): boolean {
  const isMemoized =
    declared !== null && isMemoizedCallbackRef(declared, input.rules);
  const isCustomCallback =
    t.isVariableDeclarator(declared) &&
    t.isCallExpression(declared.init) &&
    customHookName(declared.init, input.rules) !== null;
  if (!isMemoized && !isCustomCallback) return false;
  input.rules.runtime.add(PORT_RUNTIME.hostRefProp);
  const bind = t.callExpression(t.identifier(PORT_RUNTIME.hostRefProp), [
    t.arrowFunctionExpression([], ref),
  ]);
  path.node.value = t.jsxExpressionContainer(bind);
  return true;
}

// Rewrites callback/hook refs on handleless components and memoized callbacks on host tags
export function bindHookRefs(
  returned: NodePath<ReturnStatement>,
  input: ITsxComponentInput,
  apis: Set<ISolidApi>,
): ReadonlySet<JSXAttribute> {
  const bound = new Set<JSXAttribute>();
  let binder: string | null = null;
  returned.parentPath.traverse({
    JSXAttribute(path) {
      if (bound.has(path.node)) return;
      const target = refAttributeTarget(path, input);
      if (target === null) return;
      const { ref, tag } = target;
      const binding = path.scope.getBinding(ref.name);
      const declared = binding?.constant ? binding.path.node : null;
      if (isHostTag(tag)) {
        if (bindHostMemoRef(path, ref, declared, input)) bound.add(path.node);
        return;
      }
      if (tag.kind !== TAG_KIND.component || tag.hasHandle) return;
      const isLocalCallback =
        declared !== null && isCallbackInitializer(declared, input.rules);
      if (!isHookResult(path, ref) && !isLocalCallback) return;
      if (binder === null) {
        apis.add(SOLID_API.onCleanup);
        binder = returned.scope.generateUid('bindHookRef');
        const binderDecl = t.variableDeclarator(
          t.identifier(binder),
          hookRefBinder(SOLID_API.onCleanup),
        );
        returned.insertBefore(t.variableDeclaration('const', [binderDecl]));
      }
      bound.add(path.node);
      path.node.value = t.jsxExpressionContainer(
        t.callExpression(t.identifier(binder), [ref]),
      );
    },
  });
  return bound;
}
