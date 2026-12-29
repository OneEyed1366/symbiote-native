import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  CallExpression,
  ConditionalExpression,
  Expression,
  Function as IFunction,
  Identifier,
  IfStatement,
  Program,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { SOLID_API } from './reactivity.ts';

function parameterOf(
  call: NodePath<CallExpression>,
): NodePath<Identifier> | null {
  const callee = call.get('callee');
  if (!callee.isIdentifier() || call.node.arguments.length !== 0) return null;
  const binding = callee.scope.getBinding(callee.node.name);
  const parent = binding?.path.parentPath;
  if (
    !binding ||
    !parent?.isFunction() ||
    !parent.node.params.some(param => param === binding.path.node)
  )
    return null;
  const parameter = binding.path.node;
  if (
    !t.isIdentifier(parameter) ||
    !t.isTSTypeAnnotation(parameter.typeAnnotation)
  )
    return null;
  const type = parameter.typeAnnotation.typeAnnotation;
  if (
    !t.isTSTypeReference(type) ||
    !t.isIdentifier(type.typeName, { name: SOLID_API.accessor })
  )
    return null;
  return callee;
}

function guardedParameter(
  fn: NodePath<ArrowFunctionExpression>,
): string | null {
  const match: { name: string | null } = { name: null };
  fn.traverse({
    Function(path) {
      path.skip();
    },
    IfStatement(path) {
      if (match.name !== null) return;
      path.get('test').traverse({
        CallExpression(call) {
          for (const argument of call.get('arguments')) {
            if (!argument.isMemberExpression()) continue;
            const object = argument.get('object');
            if (!object.isCallExpression()) continue;
            const parameter = parameterOf(object);
            if (!parameter) continue;
            let found = false;
            path.get('consequent').traverse({
              MemberExpression(member) {
                if (t.isNodesEquivalent(member.node, argument.node))
                  found = true;
              },
            });
            if (found) match.name = parameter.node.name;
          }
        },
      });
    },
  });
  return match.name;
}

// Keep earlier statements in order when taking the first read
function firstGuard(
  fn: NodePath<ArrowFunctionExpression>,
  name: string,
): NodePath<IfStatement> | null {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return null;
  const first = body
    .get('body')
    .find(statement =>
      someNode(
        statement.node,
        node =>
          t.isCallExpression(node) &&
          t.isIdentifier(node.callee, { name }) &&
          node.arguments.length === 0,
      ),
    );
  if (!first?.isIfStatement()) return null;
  let test = first.node.test;
  while (t.isLogicalExpression(test)) test = test.left;
  if (!t.isMemberExpression(test) || !t.isCallExpression(test.object))
    return null;
  if (!t.isIdentifier(test.object.callee, { name })) return null;
  return test.object.arguments.length === 0 ? first : null;
}

export function snapshotGuardedConfig(program: NodePath<Program>): void {
  program.traverse({
    CallExpression(path) {
      if (!t.isIdentifier(path.node.callee, { name: SOLID_API.createMemo }))
        return;
      const argument = path.get('arguments.0');
      if (
        !argument.isArrowFunctionExpression() ||
        !argument.get('body').isBlockStatement()
      )
        return;
      const name = guardedParameter(argument);
      if (!name) return;
      const first = firstGuard(argument, name);
      if (!first) return;
      const binding = argument.scope.getBinding(name);
      const local = argument.scope.generateUidIdentifier(name);
      argument.traverse({
        Function(nested) {
          nested.skip();
        },
        CallExpression(read) {
          const parameter = parameterOf(read);
          if (
            !parameter ||
            parameter.node.name !== name ||
            parameter.scope.getBinding(name) !== binding
          )
            return;
          read.replaceWith(t.cloneNode(local));
        },
      });
      first.insertBefore(
        t.variableDeclaration('const', [
          t.variableDeclarator(local, t.callExpression(t.identifier(name), [])),
        ]),
      );
    },
  });
}

function isGetterCall(
  node: Expression | null | undefined,
  getters: ReadonlySet<string>,
): node is CallExpression & { callee: { type: 'Identifier'; name: string } } {
  return (
    t.isCallExpression(node) &&
    node.arguments.length === 0 &&
    t.isIdentifier(node.callee) &&
    getters.has(node.callee.name)
  );
}

function collectNegatedGetters(
  test: Expression,
  getters: ReadonlySet<string>,
  found: Set<string>,
): void {
  if (t.isUnaryExpression(test, { operator: '!' })) {
    if (isGetterCall(test.argument, getters))
      found.add(test.argument.callee.name);
    return;
  }
  if (t.isLogicalExpression(test, { operator: '||' })) {
    collectNegatedGetters(test.left, getters, found);
    collectNegatedGetters(test.right, getters, found);
  }
}

function componentGetters(fn: NodePath<IFunction>): Set<string> {
  const getters = new Set<string>();
  const { body } = fn.node;
  if (!t.isBlockStatement(body)) return getters;
  for (const stmt of body.body) {
    if (!t.isVariableDeclaration(stmt)) continue;
    for (const decl of stmt.declarations) {
      if (t.isIdentifier(decl.id) && t.isCallExpression(decl.init)) {
        getters.add(decl.id.name);
      }
    }
  }
  return getters;
}

function wrapGuardedConditional(
  cond: NodePath<ConditionalExpression>,
  getters: ReadonlySet<string>,
): void {
  if (!t.isNullLiteral(cond.node.consequent)) return;
  const tested = new Set<string>();
  collectNegatedGetters(cond.node.test, getters, tested);
  if (tested.size === 0) return;

  const usedInAlt = new Set<string>();
  cond.get('alternate').traverse({
    CallExpression(call) {
      if (isGetterCall(call.node, tested)) usedInAlt.add(call.node.callee.name);
    },
  });
  if (usedInAlt.size === 0) return;

  const aliases = new Map<string, string>();
  const declarations: VariableDeclarator[] = [];
  for (const name of usedInAlt) {
    const alias = cond.scope.generateUid(name);
    aliases.set(name, alias);
    declarations.push(
      t.variableDeclarator(
        t.identifier(alias),
        t.callExpression(t.identifier(name), []),
      ),
    );
  }

  cond.traverse({
    CallExpression(call) {
      if (!isGetterCall(call.node, usedInAlt)) return;
      const alias = aliases.get(call.node.callee.name);
      if (alias) call.replaceWith(t.identifier(alias));
    },
  });

  const iife = t.callExpression(
    t.arrowFunctionExpression(
      [],
      t.blockStatement([
        t.variableDeclaration('const', declarations),
        t.returnStatement(cond.node),
      ]),
    ),
    [],
  );
  cond.replaceWith(iife);
  cond.skip();
}

// Snapshots zero-arg getter calls narrowed by an early-return ternary guard in Solid JSX
export function narrowGuardedGetters(fn: NodePath<IFunction>): void {
  const getters = componentGetters(fn);
  if (getters.size === 0) return;
  fn.traverse({
    ConditionalExpression(cond) {
      wrapGuardedConditional(cond, getters);
    },
  });
}
