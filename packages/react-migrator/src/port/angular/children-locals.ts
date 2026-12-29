// Inlines conditional JSX locals and lowers `Children.toArray` find/filter partitions
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  ConditionalExpression,
  Expression,
  Function as IFunction,
  JSXElement,
  JSXExpressionContainer,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

const isJsxBranch = (node: Expression): boolean =>
  t.isJSXElement(node) || t.isJSXFragment(node);

function isConditionalJsxLocal(
  init: Expression | null | undefined,
): init is ConditionalExpression {
  return (
    t.isConditionalExpression(init) &&
    isJsxBranch(init.consequent) &&
    isJsxBranch(init.alternate)
  );
}

function inlineConditionalJsxLocals(fn: NodePath<IFunction>): void {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  for (const statement of [...body.get('body')]) {
    if (
      !statement.isVariableDeclaration({ kind: 'const' }) ||
      statement.node.declarations.length !== 1
    )
      continue;
    const [decl] = statement.node.declarations;
    if (!decl || !t.isIdentifier(decl.id) || !isConditionalJsxLocal(decl.init))
      continue;
    const binding = statement.scope.getBinding(decl.id.name);
    const [ref] = binding?.referencePaths ?? [];
    if (
      binding?.referencePaths.length !== 1 ||
      !ref?.parentPath?.isJSXExpressionContainer()
    )
      continue;
    ref.replaceWith(decl.init);
    statement.remove();
  }
}

function isCallTo(
  node: Expression | null | undefined,
  object: string,
  property: string,
): node is CallExpression {
  return (
    t.isCallExpression(node) &&
    t.isMemberExpression(node.callee, { computed: false }) &&
    t.isIdentifier(node.callee.object, { name: object }) &&
    t.isIdentifier(node.callee.property, { name: property })
  );
}

function isValidElementCall(node: Expression, param: string): boolean {
  return (
    t.isCallExpression(node) &&
    t.isIdentifier(node.callee, { name: 'isValidElement' }) &&
    node.arguments.length === 1 &&
    t.isIdentifier(node.arguments[0], { name: param })
  );
}

function typeCheckTarget(
  expr: Expression,
  param: string,
  negated: boolean,
): string | null {
  const op = negated ? '||' : '&&';
  const cmp = negated ? '!==' : '===';
  if (!t.isLogicalExpression(expr, { operator: op })) return null;
  const check = negated
    ? t.isUnaryExpression(expr.left, { operator: '!' }) &&
      isValidElementCall(expr.left.argument, param)
    : isValidElementCall(expr.left, param);
  const rhs = expr.right;
  if (
    !check ||
    !t.isBinaryExpression(rhs, { operator: cmp }) ||
    !t.isMemberExpression(rhs.left, { computed: false }) ||
    !t.isIdentifier(rhs.left.object, { name: param }) ||
    !t.isIdentifier(rhs.left.property, { name: 'type' }) ||
    !t.isIdentifier(rhs.right)
  )
    return null;
  return rhs.right.name;
}

function arrayPredicateTarget(
  stmt: Statement | undefined,
  arrayName: string,
  method: 'find' | 'filter',
): { local: string; target: string } | null {
  if (!t.isVariableDeclaration(stmt) || stmt.declarations.length !== 1)
    return null;
  const [decl] = stmt.declarations;
  if (
    !decl ||
    !t.isIdentifier(decl.id) ||
    !isCallTo(decl.init, arrayName, method)
  )
    return null;
  const [cb] = decl.init.arguments;
  if (
    !t.isArrowFunctionExpression(cb) ||
    cb.params.length !== 1 ||
    !t.isIdentifier(cb.params[0]) ||
    !t.isExpression(cb.body)
  )
    return null;
  const target = typeCheckTarget(
    cb.body,
    cb.params[0].name,
    method === 'filter',
  );
  return target === null ? null : { local: decl.id.name, target };
}

function partitionBody(body: BlockStatement) {
  const stmts = body.body;
  const start =
    stmts.length === 5 && t.isIfStatement(stmts[0])
      ? 1
      : stmts.length === 4
        ? 0
        : -1;
  if (start < 0) return null;
  const arrStmt = stmts[start];
  if (!t.isVariableDeclaration(arrStmt) || arrStmt.declarations.length !== 1)
    return null;
  const [arrDecl] = arrStmt.declarations;
  if (
    !arrDecl ||
    !t.isIdentifier(arrDecl.id) ||
    !isCallTo(arrDecl.init, 'Children', 'toArray') ||
    arrDecl.init.arguments.length !== 1 ||
    !t.isExpression(arrDecl.init.arguments[0])
  )
    return null;
  const found = arrayPredicateTarget(stmts[start + 1], arrDecl.id.name, 'find');
  const filtered = arrayPredicateTarget(
    stmts[start + 2],
    arrDecl.id.name,
    'filter',
  );
  const ret = stmts[start + 3];
  if (!found || !filtered || found.target !== filtered.target) return null;
  if (!t.isReturnStatement(ret) || !t.isJSXFragment(ret.argument)) return null;
  return {
    children: arrDecl.init.arguments[0],
    fragment: ret.argument,
    matched: found.local,
    rest: filtered.local,
    target: found.target,
  };
}

function replaceSlotIdentifiers(
  children: JSXElement['children'],
  slots: {
    matched: string;
    rest: string;
    children: Expression;
    target: string;
  },
): void {
  for (const child of children) {
    if (t.isJSXElement(child)) {
      replaceSlotIdentifiers(child.children, slots);
      continue;
    }
    if (!t.isJSXExpressionContainer(child)) continue;
    const expr: JSXExpressionContainer['expression'] = child.expression;
    if (t.isIdentifier(expr, { name: slots.rest })) {
      child.expression = t.cloneNode(slots.children);
    } else if (t.isIdentifier(expr, { name: slots.matched })) {
      const id = t.identifier(slots.matched);
      id.extra = {
        slotSelect: { selector: slots.target, query: `${slots.matched}Slot` },
      };
      child.expression = id;
    }
  }
}

function inlineChildrenArrayPartition(fn: NodePath<IFunction>): void {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  for (const statement of [...body.get('body')]) {
    if (
      !statement.isVariableDeclaration({ kind: 'const' }) ||
      statement.node.declarations.length !== 1
    )
      continue;
    const [decl] = statement.node.declarations;
    if (!decl || !t.isIdentifier(decl.id) || !t.isCallExpression(decl.init))
      continue;
    const callee = decl.init.callee;
    if (
      !t.isArrowFunctionExpression(callee) ||
      decl.init.arguments.length !== 0 ||
      !t.isBlockStatement(callee.body)
    )
      continue;
    const parsed = partitionBody(callee.body);
    const binding = statement.scope.getBinding(decl.id.name);
    const [ref] = binding?.referencePaths ?? [];
    if (
      !parsed ||
      binding?.referencePaths.length !== 1 ||
      !ref?.parentPath?.isJSXExpressionContainer()
    )
      continue;
    replaceSlotIdentifiers(parsed.fragment.children, parsed);
    ref.replaceWith(parsed.fragment);
    statement.remove();
  }
}

export function lowerAngularChildrenLocals(fn: NodePath<IFunction>): void {
  inlineConditionalJsxLocals(fn);
  inlineChildrenArrayPartition(fn);
}

export function slotSelectOf(
  child: JSXElement['children'][number],
): { selector: string; query: string } | null {
  if (!t.isJSXExpressionContainer(child)) return null;
  const info = child.expression.extra?.slotSelect;
  if (typeof info !== 'object' || info === null) return null;
  const selector = Reflect.get(info, 'selector');
  const query = Reflect.get(info, 'query');
  if (typeof selector !== 'string' || typeof query !== 'string') return null;
  return { selector, query };
}

export function pairElementsOf(
  child: JSXElement['children'][number],
): { test: Expression; consequent: JSXElement; alternate: JSXElement } | null {
  if (!t.isJSXExpressionContainer(child)) return null;
  const { expression } = child;
  if (
    !t.isConditionalExpression(expression) ||
    !t.isJSXElement(expression.consequent) ||
    !t.isJSXElement(expression.alternate)
  )
    return null;
  return {
    test: expression.test,
    consequent: expression.consequent,
    alternate: expression.alternate,
  };
}
