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

function singleVarDecl(
  stmt: Statement | undefined,
): { name: string; init: Expression | undefined } | null {
  if (!t.isVariableDeclaration(stmt) || stmt.declarations.length !== 1)
    return null;
  const [decl] = stmt.declarations;
  return decl && t.isIdentifier(decl.id)
    ? { name: decl.id.name, init: decl.init ?? undefined }
    : null;
}

function tryInlineJsxConst(
  statement: NodePath<Statement>,
  replace: (init: Expression) => Expression | null,
): boolean {
  if (!statement.isVariableDeclaration({ kind: 'const' })) return false;
  const decl = singleVarDecl(statement.node);
  if (!decl?.init) return false;
  const binding = statement.scope.getBinding(decl.name);
  const [ref] = binding?.referencePaths ?? [];
  if (
    binding?.referencePaths.length !== 1 ||
    !ref?.parentPath?.isJSXExpressionContainer()
  )
    return false;
  const next = replace(decl.init);
  if (!next) return false;
  if (t.isJSXFragment(next)) {
    ref.parentPath.replaceWithMultiple(next.children);
  } else {
    ref.replaceWith(next);
  }
  statement.remove();
  return true;
}

function forEachSingleJsxConst(
  fn: NodePath<IFunction>,
  replace: (init: Expression) => Expression | null,
): void {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  let changed = false;
  for (const statement of body.get('body')) {
    if (tryInlineJsxConst(statement, replace)) changed = true;
  }
  if (changed) fn.scope.crawl();
}

function inlineConditionalJsxLocals(fn: NodePath<IFunction>): void {
  forEachSingleJsxConst(fn, (init) =>
    isConditionalJsxLocal(init) ? init : null,
  );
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
  if (!check) return null;
  const rhs = expr.right;
  if (!t.isBinaryExpression(rhs, { operator: cmp })) return null;
  const isTypeProp =
    t.isMemberExpression(rhs.left, { computed: false }) &&
    t.isIdentifier(rhs.left.object, { name: param }) &&
    t.isIdentifier(rhs.left.property, { name: 'type' });
  if (!isTypeProp || !t.isIdentifier(rhs.right)) return null;
  return rhs.right.name;
}

function arrayPredicateTarget(
  stmt: Statement | undefined,
  arrayName: string,
  method: 'find' | 'filter',
): { local: string; target: string } | null {
  const decl = singleVarDecl(stmt);
  if (!decl || !isCallTo(decl.init, arrayName, method)) return null;
  const [cb] = decl.init.arguments;
  if (!t.isArrowFunctionExpression(cb) || cb.params.length !== 1) return null;
  if (!t.isIdentifier(cb.params[0]) || !t.isExpression(cb.body)) return null;
  const target = typeCheckTarget(cb.body, cb.params[0].name, method === 'filter');
  return target === null ? null : { local: decl.name, target };
}

function partitionBody(body: BlockStatement) {
  const stmts = body.body;
  let start = -1;
  if (stmts.length === 5 && t.isIfStatement(stmts[0])) start = 1;
  else if (stmts.length === 4) start = 0;
  if (start < 0) return null;
  const listDecl = singleVarDecl(stmts[start]);
  if (!listDecl || !isCallTo(listDecl.init, 'Children', 'toArray')) return null;
  const [childrenArg] = listDecl.init.arguments;
  if (listDecl.init.arguments.length !== 1 || !t.isExpression(childrenArg))
    return null;
  const found = arrayPredicateTarget(stmts[start + 1], listDecl.name, 'find');
  const filtered = arrayPredicateTarget(
    stmts[start + 2],
    listDecl.name,
    'filter',
  );
  const ret = stmts[start + 3];
  if (!found || !filtered || found.target !== filtered.target) return null;
  if (!t.isReturnStatement(ret) || !t.isJSXFragment(ret.argument)) return null;
  return {
    children: childrenArg,
    fragment: ret.argument,
    matched: found.local,
    rest: filtered.local,
    target: found.target,
  };
}

function replaceSlotIdentifiers(
  children: JSXElement['children'],
  slots: { matched: string; rest: string; children: Expression; target: string },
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

function partitionArrowOf(init: Expression): BlockStatement | null {
  if (!t.isCallExpression(init)) return null;
  let candidate: Expression | undefined;
  if (init.arguments.length === 0 && t.isExpression(init.callee)) {
    candidate = init.callee;
  } else if (
    t.isIdentifier(init.callee, { name: 'useMemo' }) &&
    t.isExpression(init.arguments[0])
  ) {
    candidate = init.arguments[0];
  }
  if (!t.isArrowFunctionExpression(candidate)) return null;
  return t.isBlockStatement(candidate.body) ? candidate.body : null;
}

function inlineChildrenArrayPartition(fn: NodePath<IFunction>): void {
  forEachSingleJsxConst(fn, (init) => {
    const body = partitionArrowOf(init);
    if (!body) return null;
    const parsed = partitionBody(body);
    if (!parsed) return null;
    replaceSlotIdentifiers(parsed.fragment.children, parsed);
    return parsed.fragment;
  });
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
  if (!t.isConditionalExpression(expression)) return null;
  if (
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
