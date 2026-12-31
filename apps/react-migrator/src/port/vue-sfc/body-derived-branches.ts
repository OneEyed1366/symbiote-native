import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  IfStatement,
  JSXExpressionContainer,
  Node,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  NAMESPACE,
  REACT_API,
  reactImportOf,
  type IReactBindings,
} from '../react-shapes.ts';

const CHILDREN_KEY = 'children';

export function isStepLocal(
  path: NodePath,
  name: string,
  step: NodePath,
): boolean {
  const binding = path.scope.getBinding(name);
  return Boolean(binding && binding.path.find(parent => parent === step));
}

function classifyChildCall(
  path: NodePath<CallExpression>,
  react: IReactBindings,
): 'visit' | 'check' | null {
  const { callee, arguments: args } = path.node;
  if (!t.isMemberExpression(callee, { computed: false })) return null;
  const holder = callee.object;
  if (
    t.isIdentifier(callee.property, { name: 'forEach' }) &&
    t.isMemberExpression(holder, { computed: false })
  ) {
    const isChildren =
      t.isIdentifier(holder.property, { name: 'Children' }) &&
      t.isIdentifier(holder.object) &&
      reactImportOf(path, holder.object.name, react) === NAMESPACE;
    const hasCallback =
      args.length === 2 &&
      t.isArrowFunctionExpression(args[1], { async: false });
    if (isChildren && hasCallback) return 'visit';
  }
  const isCheck =
    t.isIdentifier(callee.property, { name: 'isValidElement' }) &&
    t.isIdentifier(holder) &&
    reactImportOf(path, holder.name, react) === NAMESPACE;
  return isCheck ? 'check' : null;
}

function partitionsChildren(
  step: NodePath<IfStatement>,
  names: string[],
  react: IReactBindings,
): CallExpression | null {
  let visit: Node | undefined;
  let forEachCall: CallExpression | null = null;
  const reject = (path: NodePath) => {
    visit = undefined;
    forEachCall = null;
    path.stop();
  };
  step.traverse({
    CallExpression(path) {
      const kind = classifyChildCall(path, react);
      if (kind === 'visit') {
        forEachCall = path.node;
        visit = path.node.arguments[1];
      } else if (kind !== 'check') {
        reject(path);
      }
    },
    Function(path) {
      if (path.node !== visit) reject(path);
    },
    ReturnStatement(path) {
      if (!visit || path.getFunctionParent()?.node !== visit) reject(path);
    },
    AssignmentExpression(path) {
      const { left, operator } = path.node;
      if (operator !== '=' || !t.isIdentifier(left)) return reject(path);
      if (isStepLocal(path, left.name, step)) return;
      if (!names.includes(left.name)) reject(path);
    },
    ThrowStatement: reject,
    UpdateExpression: reject,
    UnaryExpression(path) {
      if (path.node.operator === 'delete') reject(path);
    },
    OptionalCallExpression: reject,
    NewExpression: reject,
    TaggedTemplateExpression: reject,
    AwaitExpression: reject,
    YieldExpression: reject,
  });
  return visit ? forEachCall : null;
}

function collectReadContainers(
  body: NodePath<BlockStatement>,
  names: string[],
): {
  parentPath: NodePath;
  containers: NodePath<JSXExpressionContainer>[];
} | null {
  const containers: NodePath<JSXExpressionContainer>[] = [];
  let parentPath: NodePath | null = null;
  for (const name of names) {
    const binding = body.scope.getBinding(name);
    if (!binding || binding.referencePaths.length !== 1) return null;
    const container = binding.referencePaths[0].parentPath;
    if (
      !container?.isJSXExpressionContainer() ||
      container.listKey !== CHILDREN_KEY
    )
      return null;
    if (parentPath && container.parentPath !== parentPath) return null;
    parentPath = container.parentPath;
    containers.push(container);
  }
  return parentPath ? { parentPath, containers } : null;
}

function orderedPartitionReads(
  body: NodePath<BlockStatement>,
  names: string[],
): NodePath<JSXExpressionContainer>[] | null {
  const collected = collectReadContainers(body, names);
  if (!collected) return null;
  const { parentPath, containers } = collected;
  if (!parentPath.isJSXElement() && !parentPath.isJSXFragment()) return null;
  const siblings = parentPath.node.children;
  const indexed = containers
    .map(container => ({ index: siblings.indexOf(container.node), container }))
    .sort((a, b) => a.index - b.index);
  const first = indexed[0];
  const last = indexed.at(-1);
  if (!first || !last || first.index < 0) return null;
  const used = new Set(indexed.map(item => item.index));
  for (let i = first.index; i <= last.index; i += 1) {
    const sibling = siblings[i];
    if (!used.has(i) && !(t.isJSXText(sibling) && sibling.value.trim() === ''))
      return null;
  }
  return indexed.map(item => item.container);
}

function cacheSharedTest(
  body: NodePath<BlockStatement>,
  step: IfStatement,
  forEachCall: CallExpression,
): Statement[] {
  const [source] = forEachCall.arguments;
  if (!t.isIdentifier(step.test) || !t.isIdentifier(source)) return [step];
  if (step.test.name !== source.name) return [step];
  const cached = body.scope.generateUidIdentifier(CHILDREN_KEY);
  const decl = t.variableDeclaration('const', [
    t.variableDeclarator(cached, t.cloneNode(step.test)),
  ]);
  step.test = t.cloneNode(cached);
  forEachCall.arguments[0] = t.cloneNode(cached);
  return [decl, step];
}

type IPartitionCandidate = {
  body: NodePath<BlockStatement>;
  decls: NodePath<Statement>[];
  names: string[];
  step: NodePath<IfStatement>;
  react: Map<string, string>;
};

function partitionReads(candidate: IPartitionCandidate) {
  const { body, names, step, react } = candidate;
  const isEnclosed = names.every(local => {
    const writes = body.scope.getBinding(local)?.constantViolations;
    return (
      writes?.length && writes.every(write => write.find(path => path === step))
    );
  });
  const forEachCall = isEnclosed
    ? partitionsChildren(step, names, react)
    : null;
  const reads = forEachCall ? orderedPartitionReads(body, names) : null;
  return forEachCall && reads ? { forEachCall, reads } : null;
}

// Kept as one options object so callers cannot swap matching path arguments
function tryInlinePartition(candidate: IPartitionCandidate): void {
  const { body, decls, step } = candidate;
  const found = partitionReads(candidate);
  if (!found) return;
  const { forEachCall, reads } = found;
  const fragment = t.jsxFragment(
    t.jsxOpeningFragment(),
    t.jsxClosingFragment(),
    reads.map(read => t.cloneNode(read.node)),
  );
  const bodyStatements = [
    ...decls.map(decl => decl.node),
    ...cacheSharedTest(body, step.node, forEachCall),
    t.returnStatement(fragment),
  ];
  const iife = t.jsxExpressionContainer(
    t.callExpression(
      t.arrowFunctionExpression([], t.blockStatement(bodyStatements)),
      [],
    ),
  );
  reads[0].replaceWith(iife);
  reads.slice(1).forEach(read => read.remove());
  decls.forEach(decl => decl.remove());
  step.remove();
  body.scope.crawl();
}

function branchStatements(statement: Statement): Statement[] {
  return t.isBlockStatement(statement) ? statement.body : [statement];
}

function collectBranchAssignments(
  statements: Statement[],
  names: ReadonlySet<string>,
): Map<string, Expression> | null {
  const assigned = new Map<string, Expression>();
  for (const stmt of statements) {
    if (!t.isExpressionStatement(stmt)) return null;
    const { expression } = stmt;
    if (!t.isAssignmentExpression(expression, { operator: '=' })) return null;
    if (!t.isIdentifier(expression.left) || !names.has(expression.left.name))
      return null;
    if (assigned.has(expression.left.name)) return null;
    assigned.set(expression.left.name, expression.right);
  }
  return assigned;
}

type IRewriteTarget = {
  partitionId: string;
  locals: ReadonlySet<string>;
  isDrawn: boolean;
};

const isNonNullishFallback = (expr: Expression): boolean =>
  t.isLogicalExpression(expr, { operator: '??' }) &&
  !t.isNullLiteral(expr.right) &&
  !t.isIdentifier(expr.right, { name: 'undefined' });

function rewritePartitionExpr(
  expr: Expression,
  target: IRewriteTarget,
): Expression {
  const { partitionId, locals, isDrawn } = target;
  const plain: IRewriteTarget = { partitionId, locals, isDrawn: false };
  if (t.isIdentifier(expr) && locals.has(expr.name)) {
    const member = t.memberExpression(
      t.identifier(partitionId),
      t.identifier(expr.name),
    );
    if (isDrawn) member.extra = { hookResult: true };
    return member;
  }
  if (isDrawn && t.isLogicalExpression(expr) && isNonNullishFallback(expr)) {
    const left = rewritePartitionExpr(expr.left, plain);
    const drawnLeft = rewritePartitionExpr(t.cloneNode(expr.left), target);
    const right = rewritePartitionExpr(expr.right, target);
    return t.conditionalExpression(left, drawnLeft, right);
  }
  if (t.isConditionalExpression(expr)) {
    expr.test = rewritePartitionExpr(expr.test, plain);
    expr.consequent = rewritePartitionExpr(expr.consequent, target);
    expr.alternate = rewritePartitionExpr(expr.alternate, target);
    return expr;
  }
  if (t.isLogicalExpression(expr)) {
    expr.left = rewritePartitionExpr(expr.left, plain);
    expr.right = rewritePartitionExpr(expr.right, target);
    return expr;
  }
  if (t.isJSXElement(expr)) {
    expr.children = expr.children.map(child => {
      if (
        t.isJSXExpressionContainer(child) &&
        t.isExpression(child.expression)
      ) {
        child.expression = rewritePartitionExpr(child.expression, {
          partitionId,
          locals,
          isDrawn: true,
        });
      }
      return child;
    });
  }
  return expr;
}

function fragmentOf(
  order: string[],
  assigned: ReadonlyMap<string, Expression>,
) {
  return t.jsxFragment(
    t.jsxOpeningFragment(),
    t.jsxClosingFragment(),
    order.map(name =>
      t.jsxExpressionContainer(assigned.get(name) ?? t.nullLiteral()),
    ),
  );
}

function memoizedPartitionDecl(
  partitionId: ReturnType<typeof t.identifier>,
  prelude: Statement[],
) {
  const localNames = prelude.flatMap(stmt => {
    if (!t.isVariableDeclaration(stmt, { kind: 'let' })) return [];
    const [first, ...others] = stmt.declarations;
    return first && others.length === 0 && t.isIdentifier(first.id)
      ? [first.id.name]
      : [];
  });
  const fields = localNames.map(name =>
    t.objectProperty(t.identifier(name), t.identifier(name)),
  );
  const memo = t.callExpression(t.identifier(REACT_API.useMemo), [
    t.arrowFunctionExpression(
      [],
      t.blockStatement([
        ...prelude,
        t.returnStatement(t.objectExpression(fields)),
      ]),
    ),
  ]);
  return {
    decl: t.variableDeclaration('const', [
      t.variableDeclarator(partitionId, memo),
    ]),
    locals: new Set(localNames),
  };
}

function tryTemplatePartition(candidate: IPartitionCandidate): void {
  const { body, decls, names, step, react } = candidate;
  const found = partitionReads(candidate);
  if (!found || !step.node.alternate) return;
  const { forEachCall, reads } = found;
  const consequentStmts = branchStatements(step.node.consequent);
  const forEachIndex = consequentStmts.findIndex(
    stmt => t.isExpressionStatement(stmt) && stmt.expression === forEachCall,
  );
  if (forEachIndex < 0) return;
  const prelude = consequentStmts.slice(0, forEachIndex + 1);
  const nameSet = new Set(names);
  const consequent = collectBranchAssignments(
    consequentStmts.slice(forEachIndex + 1),
    nameSet,
  );
  const alternate = collectBranchAssignments(
    branchStatements(step.node.alternate),
    nameSet,
  );
  if (!consequent || !alternate) return;
  const partitionId = body.scope.generateUidIdentifier('partition');
  const { decl: partitionDecl, locals } = memoizedPartitionDecl(
    partitionId,
    prelude,
  );
  const drawn: IRewriteTarget = {
    partitionId: partitionId.name,
    locals,
    isDrawn: true,
  };
  for (const [key, expr] of consequent) {
    consequent.set(key, rewritePartitionExpr(expr, drawn));
  }
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  decls[0].insertBefore(partitionDecl);
  const order = reads.flatMap(read =>
    t.isIdentifier(read.node.expression) ? [read.node.expression.name] : [],
  );
  const conditional = t.jsxExpressionContainer(
    t.conditionalExpression(
      t.cloneNode(step.node.test),
      fragmentOf(order, consequent),
      fragmentOf(order, alternate),
    ),
  );
  reads[0].replaceWith(conditional);
  reads.slice(1).forEach(read => read.remove());
  decls.forEach(decl => decl.remove());
  step.remove();
  body.scope.crawl();
}

// Inline consecutive child-partition outputs as one render-time call so slots stay live
export function foldChildPartitions(
  body: NodePath<BlockStatement>,
  react: Map<string, string>,
  hasJsxExpressions = true,
): void {
  const apply = hasJsxExpressions ? tryInlinePartition : tryTemplatePartition;
  let decls: NodePath<Statement>[] = [];
  let names: string[] = [];
  for (const step of body.get('body')) {
    const declarations = step.isVariableDeclaration({ kind: 'let' })
      ? step.node.declarations
      : [];
    const first = declarations.length === 1 ? declarations[0] : null;
    const localName =
      first && t.isIdentifier(first.id) && t.isNullLiteral(first.init)
        ? first.id.name
        : null;
    if (localName) {
      decls.push(step);
      names.push(localName);
      continue;
    }
    if (names.length > 1 && step.isIfStatement() && step.node.alternate) {
      apply({ body, decls, names, step, react });
    }
    names = [];
    decls = [];
  }
}
