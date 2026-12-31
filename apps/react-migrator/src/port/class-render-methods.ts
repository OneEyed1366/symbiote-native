// A class method that only draws is written where the render calls it, its steps with the render's
import type { NodePath } from '@babel/traverse';
import type { ClassDeclaration, ClassMethod, Expression } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { RENDER } from './class-members.ts';
import { guardLogs } from './vue-sfc/early-returns.ts';

const isRender = (member: NodePath): boolean =>
  member.isClassMethod() && t.isIdentifier(member.node.key, { name: RENDER });

// The markup a method without parameters returns last, with no return before it
function drawnBy(method: NodePath<ClassMethod>): Expression | null {
  let returns = 0;
  method.traverse({
    Function: path => path.skip(),
    ReturnStatement: () => {
      returns += 1;
    },
  });
  const { body, params } = method.node;
  const last = body.body.at(-1);
  const drawn = t.isReturnStatement(last) ? last.argument : null;
  const isMarkup = t.isJSXElement(drawn) || t.isJSXFragment(drawn);
  return isMarkup && returns === 1 && params.length === 0 ? drawn : null;
}

// The calls `this.name()` of the render; null where the method is read any other way
function callsOf(
  declaration: NodePath<ClassDeclaration>,
  name: string,
): NodePath[] | null {
  const calls: NodePath[] = [];
  let isReadElsewise = false;
  declaration.traverse({
    MemberExpression(path) {
      const { object, property } = path.node;
      if (!t.isThisExpression(object) || !t.isIdentifier(property, { name }))
        return;
      const call = path.parentPath;
      const isPlain =
        call.isCallExpression() &&
        call.node.callee === path.node &&
        call.node.arguments.length === 0 &&
        path.findParent(isRender) !== null;
      if (isPlain) calls.push(call);
      else isReadElsewise = true;
    },
  });
  return isReadElsewise ? null : calls;
}

// Steps that open the render run on every path past its guards, so every return there has to
// draw the method
function canOpenRender(
  method: NodePath<ClassMethod>,
  render: NodePath<ClassMethod>,
  calls: NodePath[],
): boolean {
  const { body } = method.node;
  const { body: rendered } = render.node;
  const guards = rendered.body.filter(each => guardLogs(each) !== null);
  if (body.body.length === 1) return true;
  const drawing = calls.map(call => {
    const end = call.findParent(
      each =>
        each.isReturnStatement() ||
        each.isConditionalExpression() ||
        each.isLogicalExpression() ||
        each.isFunction(),
    );
    return end?.node;
  });
  let isAlways = true;
  render.traverse({
    Function: path => path.skip(),
    ReturnStatement(path) {
      const isGuard = path.findParent(each =>
        guards.some(guard => guard === each.node),
      );
      if (!isGuard && !drawing.includes(path.node)) isAlways = false;
    },
  });
  return isAlways;
}

// The method's steps open the render past its guards. A local both have takes a fresh name,
// and so does a local of the render that would hide what the method reads from outside
function joinRender(
  method: NodePath<ClassMethod>,
  render: NodePath<ClassMethod>,
  calls: NodePath[],
): void {
  const outside = method.scope.parent;
  method.traverse({
    Identifier(path) {
      if (!path.isReferencedIdentifier()) return;
      const { name } = path.node;
      const meant = outside.getBinding(name);
      if (path.scope.getBinding(name) !== meant) return;
      for (const { scope } of [render, ...calls]) {
        const taken = scope.getBinding(name);
        if (taken && taken !== meant) {
          taken.scope.rename(name, scope.generateUidIdentifier(name).name);
        }
      }
    },
  });
  for (const name of Object.keys(method.scope.bindings)) {
    if (!render.scope.hasBinding(name)) continue;
    method.scope.rename(name, method.scope.generateUidIdentifier(name).name);
  }
  const { body } = render.node;
  const steps = method.node.body;
  const pastGuards = body.body.reduce(
    (end, each, at) => (guardLogs(each) === null ? end : at + 1),
    0,
  );
  body.body.splice(pastGuards, 0, ...steps.body.slice(0, -1));
  method.remove();
}

export function inlineDrawingMethods(
  declaration: NodePath<ClassDeclaration>,
): void {
  const members = declaration.get('body').get('body');
  const render = members.find(isRender);
  if (!render?.isClassMethod()) return;
  for (const method of members) {
    if (method === render || !method.isClassMethod() || method.node.static)
      continue;
    const { key } = method.node;
    const drawn = drawnBy(method);
    const calls =
      drawn && t.isIdentifier(key) ? callsOf(declaration, key.name) : null;
    if (!drawn || !calls?.length || !canOpenRender(method, render, calls))
      continue;
    joinRender(method, render, calls);
    // After the renames, which the markup shares
    for (const call of calls) call.replaceWith(t.cloneNode(drawn));
  }
  declaration.scope.crawl();
}
