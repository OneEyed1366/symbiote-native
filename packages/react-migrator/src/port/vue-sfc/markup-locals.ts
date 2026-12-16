// A script holds no markup, so `const head = <View />` is written where `{head}` stood
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  Node,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { containsJsx, memoBody } from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';

// A function that returns markup is a render helper, which is drawn by calling it
function isDrawing(node: Expression): boolean {
  if (t.isJSXElement(node) || t.isJSXFragment(node)) return true;
  const isChoice =
    t.isConditionalExpression(node) || t.isLogicalExpression(node);
  // Looks below the node only, which is enough for a choice between elements
  return isChoice && containsJsx(node);
}

// A value derived from the props is a memo by now, the source's value sits in its getter
export function memoValue(init: Expression, react: IReactBindings): Expression {
  const value = memoBody(init, react);
  return t.isExpression(value) ? value : init;
}

// The markup is read where it lands, so each name in it has to hold one value throughout
function readsOnlyConstants(
  drawn: Expression,
  scope: NodePath['scope'],
): boolean {
  let isStable = true;
  t.traverseFast(drawn, node => {
    const isName = t.isIdentifier(node) || t.isJSXIdentifier(node);
    if (isName && scope.getBinding(node.name)?.constant === false)
      isStable = false;
  });
  return isStable;
}

// The one `{name}` among the component's own children, or null for any other use
function onlyDrawnUse(
  body: NodePath<BlockStatement>,
  name: string,
  component: Node,
): NodePath | null {
  body.scope.crawl();
  const [only, ...others] = body.scope.getBinding(name)?.referencePaths ?? [];
  if (only === undefined || others.length > 0) return null;
  const container = only.parentPath;
  if (
    !container?.isJSXExpressionContainer() ||
    container.parentPath.isJSXAttribute()
  )
    return null;
  return only.getFunctionParent()?.node === component ? only : null;
}

export function inlineMarkupLocals(
  fn: NodePath<IFunction>,
  react: IReactBindings,
): void {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  // Last first, so a local that holds an earlier one has moved before that one is looked up
  for (const statement of body.get('body').reverse()) {
    if (!statement.isVariableDeclaration({ kind: 'const' })) continue;
    const [declarator, ...more] = statement.node.declarations;
    if (!declarator?.init || more.length > 0 || !t.isIdentifier(declarator.id))
      continue;
    const drawn = memoValue(declarator.init, react);
    const use = isDrawing(drawn)
      ? onlyDrawnUse(body, declarator.id.name, fn.node)
      : null;
    // `onlyDrawnUse` has just crawled the scope, so its bindings are current
    if (!use || !readsOnlyConstants(drawn, body.scope)) continue;
    use.replaceWith(drawn);
    statement.remove();
  }
}
