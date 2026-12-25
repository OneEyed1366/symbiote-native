// A script holds no markup, so `const head = <View />` is written where `{head}` stood
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  JSXElement,
  Node,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { containsJsx, memoBody } from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { dataCall, hCall, lowerLocalJsxHelpers } from '../kept-elements.ts';
import type { ITag } from './template-attributes.ts';
import type { IHookRules } from './hook-rules.ts';
import { PORT_RUNTIME, VUE_API } from './runtime-names.ts';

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
  render: (value: Expression) => Expression | null = value =>
    isDrawing(value) ? value : null,
): void {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  // Last first, so a local that holds an earlier one has moved before that one is looked up
  for (const statement of body.get('body').reverse()) {
    if (!statement.isVariableDeclaration({ kind: 'const' })) continue;
    const [declarator, ...more] = statement.node.declarations;
    if (!declarator?.init || more.length > 0 || !t.isIdentifier(declarator.id))
      continue;
    const drawn = render(memoValue(declarator.init, react));
    if (!drawn) continue;
    const use = onlyDrawnUse(body, declarator.id.name, fn.node);
    // `onlyDrawnUse` has just crawled the scope, so its bindings are current
    if (!use || !readsOnlyConstants(drawn, body.scope)) continue;
    use.replaceWith(drawn);
    statement.remove();
  }
}

export function lowerBodyRenderHelpers(
  fn: NodePath<IFunction>,
  tagOf: (name: JSXElement['openingElement']['name']) => ITag,
  rules: IHookRules,
  isData: boolean,
): void {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  const program = body.scope.getProgramParent().path;
  if (!program.isProgram()) return;
  const lowered = lowerLocalJsxHelpers(
    body,
    { tagOf, react: rules.react, program },
    isData ? dataCall : hCall,
  );
  if (lowered === 0) return;
  if (isData) rules.runtime.add(PORT_RUNTIME.drawData);
  else rules.vueApis.add(VUE_API.h);
}
