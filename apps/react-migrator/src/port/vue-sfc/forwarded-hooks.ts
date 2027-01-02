// A hook that returns what a hook of a library factory made, beside values of its own
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  FunctionDeclaration,
  ReturnStatement,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';

const FACTORY_NAME = /^create\w*Hook$/;

// `const makeHook = createXHook(...)` with `createXHook` taken from a package
function isMadeByFactory(call: Expression, scope: NodePath['scope']): boolean {
  if (!t.isCallExpression(call) || !t.isIdentifier(call.callee)) return false;
  const made = scope.getBinding(call.callee.name)?.path;
  if (!made?.isVariableDeclarator()) return false;
  const { init } = made.node;
  if (!t.isCallExpression(init) || !t.isIdentifier(init.callee)) return false;
  const factory = made.scope.getBinding(init.callee.name)?.path;
  const declaration = factory?.parentPath;
  if (!factory?.isImportSpecifier() || !declaration?.isImportDeclaration()) {
    return false;
  }
  const { source } = declaration.node;
  const isPackage = !source.value.startsWith('.');
  return isPackage && FACTORY_NAME.test(importedNameOf(factory.node));
}

function ownReturns(fn: NodePath<FunctionDeclaration>) {
  const returns: NodePath<ReturnStatement>[] = [];
  fn.get('body').traverse({
    Function: path => path.skip(),
    ReturnStatement: path => void returns.push(path),
  });
  return returns;
}

const isForwarding = (path: NodePath<ReturnStatement>): boolean =>
  path.node.argument != null && isMadeByFactory(path.node.argument, path.scope);

export const forwardsHook = (fn: NodePath<FunctionDeclaration>): boolean =>
  ownReturns(fn).some(isForwarding);

// What the forwarded hook returns is already what a caller reads, so only the rest is boxed
export function boxOwnReturns(
  fn: NodePath<FunctionDeclaration>,
  box: (value: Expression) => Expression,
): void {
  for (const path of ownReturns(fn)) {
    const { argument } = path.node;
    if (argument != null && !isForwarding(path))
      path.node.argument = box(argument);
  }
}
