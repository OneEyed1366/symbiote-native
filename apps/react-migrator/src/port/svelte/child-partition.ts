// Lowers `tryTemplatePartition` memos in Svelte so snippets never pretend to expose `.type`
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  BlockStatement,
  CallExpression,
  Expression,
  Identifier,
  IfStatement,
  ObjectExpression,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { NAMESPACE, REACT_API } from '../react-shapes.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';

type IPartitionMemo = {
  id: Identifier;
  memoBody: BlockStatement;
  source: Expression;
  callback: ArrowFunctionExpression;
  returnObj: ObjectExpression;
};

function isReactNamespace(
  expr: Expression,
  react: IHookRules['react'],
): boolean {
  return t.isIdentifier(expr) && react.get(expr.name) === NAMESPACE;
}

function isPartitionForEach(
  call: CallExpression,
  react: IHookRules['react'],
): call is CallExpression & {
  arguments: [Expression, ArrowFunctionExpression];
} {
  const { callee, arguments: args } = call;
  if (!t.isMemberExpression(callee, { computed: false })) return false;
  if (!t.isIdentifier(callee.property, { name: 'forEach' })) return false;
  const holder = callee.object;
  const isChildren =
    (t.isIdentifier(holder, { name: PORT_RUNTIME.children }) &&
      !react.has(holder.name)) ||
    (t.isMemberExpression(holder, { computed: false }) &&
      t.isIdentifier(holder.property, { name: 'Children' }) &&
      t.isExpression(holder.object) &&
      isReactNamespace(holder.object, react));
  const [source, callback] = args;
  return (
    isChildren &&
    args.length === 2 &&
    t.isExpression(source) &&
    t.isArrowFunctionExpression(callback) &&
    t.isBlockStatement(callback.body)
  );
}

function partitionForEachIn(
  body: BlockStatement,
  react: IHookRules['react'],
): { source: Expression; callback: ArrowFunctionExpression } | null {
  for (const step of body.body) {
    if (!t.isExpressionStatement(step) || !t.isCallExpression(step.expression))
      continue;
    if (!isPartitionForEach(step.expression, react)) continue;
    const [source, callback] = step.expression.arguments;
    return { source, callback };
  }
  return null;
}

export function findPartitionMemo(
  statement: NodePath<Statement>,
  react: IHookRules['react'],
): IPartitionMemo | null {
  if (!statement.isVariableDeclaration({ kind: 'const' })) return null;
  const [decl, ...rest] = statement.node.declarations;
  if (!decl || rest.length > 0 || !t.isIdentifier(decl.id)) return null;
  const init = decl.init;
  if (!t.isCallExpression(init) || !t.isIdentifier(init.callee)) return null;
  if (init.callee.name !== REACT_API.useMemo) return null;
  const [fn] = init.arguments;
  if (!t.isArrowFunctionExpression(fn) || !t.isBlockStatement(fn.body))
    return null;
  const visit = partitionForEachIn(fn.body, react);
  const ret = fn.body.body.at(-1);
  if (!visit || !ret || !t.isReturnStatement(ret)) return null;
  if (!t.isObjectExpression(ret.argument)) return null;
  return {
    id: decl.id,
    memoBody: fn.body,
    source: visit.source,
    callback: visit.callback,
    returnObj: ret.argument,
  };
}

export function isValidElementGuard(
  stmt: Statement,
  childName: string,
  react: IHookRules['react'],
): boolean {
  if (!t.isIfStatement(stmt)) return false;
  const test = stmt.test;
  if (!t.isUnaryExpression(test, { operator: '!' })) return false;
  const call = test.argument;
  if (!t.isCallExpression(call)) return false;
  const { callee, arguments: args } = call;
  const isDirect = t.isIdentifier(callee, {
    name: PORT_RUNTIME.isValidElement,
  });
  const isMember =
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.property, { name: 'isValidElement' }) &&
    t.isExpression(callee.object) &&
    isReactNamespace(callee.object, react);
  if (!isDirect && !isMember) return false;
  const [arg] = args;
  return t.isIdentifier(arg, { name: childName });
}

function elementObjectGuard(childName: string): Expression {
  const notObject = t.binaryExpression(
    '!==',
    t.unaryExpression('typeof', t.identifier(childName)),
    t.stringLiteral('object'),
  );
  const isNull = t.binaryExpression(
    '===',
    t.identifier(childName),
    t.nullLiteral(),
  );
  const lacksType = t.unaryExpression(
    '!',
    t.binaryExpression('in', t.stringLiteral('type'), t.identifier(childName)),
  );
  return t.logicalExpression(
    '||',
    t.logicalExpression('||', notObject, isNull),
    lacksType,
  );
}

function markMatches(stmt: Statement, flag: Identifier): void {
  if (t.isBlockStatement(stmt)) {
    stmt.body.push(
      t.expressionStatement(
        t.assignmentExpression('=', t.cloneNode(flag), t.booleanLiteral(true)),
      ),
    );
    return;
  }
  if (!t.isIfStatement(stmt)) return;
  if (!t.isBlockStatement(stmt.consequent)) {
    stmt.consequent = t.blockStatement([stmt.consequent]);
  }
  markMatches(stmt.consequent, flag);
  if (stmt.alternate) markMatches(stmt.alternate, flag);
}

function widenPartitionLocals(memoBody: BlockStatement): void {
  for (const step of memoBody.body) {
    if (!t.isVariableDeclaration(step, { kind: 'let' })) continue;
    for (const decl of step.declarations) {
      if (!t.isIdentifier(decl.id)) continue;
      if (t.isNullLiteral(decl.init)) decl.init = t.identifier('undefined');
      decl.id.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
    }
  }
}

function rewriteCallback(
  partition: IPartitionMemo,
  flag: Identifier,
  react: IHookRules['react'],
): boolean {
  const { callback, memoBody, returnObj } = partition;
  const [param] = callback.params;
  if (!t.isIdentifier(param) || !t.isBlockStatement(callback.body))
    return false;
  param.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  let rewrote = false;
  const stmts = callback.body.body;
  for (let i = 0; i < stmts.length; i += 1) {
    const stmt = stmts[i];
    if (isValidElementGuard(stmt, param.name, react) && t.isIfStatement(stmt)) {
      stmt.test = elementObjectGuard(param.name);
      rewrote = true;
    } else if (t.isIfStatement(stmt)) {
      markMatches(stmt, flag);
    }
  }
  if (!rewrote) return false;
  widenPartitionLocals(memoBody);
  const flagDecl = t.variableDeclaration('let', [
    t.variableDeclarator(t.cloneNode(flag), t.booleanLiteral(false)),
  ]);
  memoBody.body.unshift(flagDecl);
  returnObj.properties.push(
    t.objectProperty(t.cloneNode(flag), t.cloneNode(flag)),
  );
  return true;
}

function mentionsPartitionMember(
  node: Expression,
  partitionName: string,
): boolean {
  let found = false;
  t.traverseFast(node, inner => {
    if (
      t.isMemberExpression(inner) &&
      t.isIdentifier(inner.object, { name: partitionName })
    ) {
      found = true;
    }
  });
  return found;
}

function wrapMatchedBranch(
  body: NodePath<BlockStatement>,
  partition: IPartitionMemo,
  flag: Identifier,
): void {
  const { source } = partition;
  body.traverse({
    ConditionalExpression(path) {
      const { consequent } = path.node;
      if (!t.isJSXFragment(consequent)) return;
      if (!mentionsPartitionMember(consequent, partition.id.name)) return;
      const check = t.memberExpression(
        t.cloneNode(partition.id),
        t.cloneNode(flag),
      );
      const fallback = t.jsxFragment(
        t.jsxOpeningFragment(),
        t.jsxClosingFragment(),
        [t.jsxExpressionContainer(t.cloneNode(source))],
      );
      path.node.consequent = t.conditionalExpression(
        check,
        consequent,
        fallback,
      );
      path.skip();
    },
  });
}

export function dropUnusedIsValidElement(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): void {
  let used = false;
  body.traverse({
    Identifier(path) {
      if (path.node.name === PORT_RUNTIME.isValidElement) used = true;
    },
  });
  if (!used) rules.runtime.delete(PORT_RUNTIME.isValidElement);
}

export function lowerSvelteChildPartitions(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): boolean {
  let lowered = false;
  for (const statement of body.get('body')) {
    const partition = findPartitionMemo(statement, rules.react);
    if (!partition) continue;
    const flag = body.scope.generateUidIdentifier('matched');
    if (!rewriteCallback(partition, flag, rules.react)) continue;
    wrapMatchedBranch(body, partition, flag);
    lowered = true;
  }
  if (lowered) dropUnusedIsValidElement(body, rules);
  return lowered;
}
