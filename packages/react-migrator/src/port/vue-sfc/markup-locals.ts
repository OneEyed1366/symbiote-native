// A script holds no markup, so `const head = <View />` is written where `{head}` stood
import { parseExpression } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  JSXElement,
  Node,
  ObjectExpression,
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

function isLocalRefBox(body: NodePath<BlockStatement>, name: string): boolean {
  const decl = body.scope.getBinding(name)?.path.node;
  if (!t.isVariableDeclarator(decl) || !t.isObjectExpression(decl.init))
    return false;
  return decl.init.properties.some(
    each =>
      t.isObjectProperty(each) &&
      !each.computed &&
      t.isIdentifier(each.key, { name: 'current' }),
  );
}

function adaptObjectRefProperty(
  body: NodePath<BlockStatement>,
  obj: ObjectExpression,
): void {
  for (const prop of obj.properties) {
    if (
      !t.isObjectProperty(prop) ||
      prop.computed ||
      !t.isIdentifier(prop.key, { name: 'ref' })
    )
      continue;
    if (!t.isIdentifier(prop.value) || !isLocalRefBox(body, prop.value.name))
      continue;
    const refName = prop.value.name;
    prop.value = parseExpression(
      `(node: unknown) => { ${refName}.current = (node && typeof node === 'object' && '$el' in node ? node.$el : node) as typeof ${refName}.current; }`,
      { plugins: ['typescript'] },
    );
  }
}

function adaptSpreadRefInVueH(body: NodePath<BlockStatement>): void {
  body.traverse({
    CallExpression(path) {
      if (!t.isIdentifier(path.node.callee, { name: VUE_API.h })) return;
      const propsArg = path.node.arguments[1];
      if (!t.isObjectExpression(propsArg)) return;
      for (const prop of propsArg.properties) {
        if (!t.isSpreadElement(prop)) continue;
        const { argument } = prop;
        if (
          !t.isMemberExpression(argument, { computed: false }) ||
          !t.isIdentifier(argument.property, { name: 'value' }) ||
          !t.isIdentifier(argument.object)
        )
          continue;
        const binding = body.scope.getBinding(argument.object.name);
        if (!binding?.path.isVariableDeclarator()) continue;
        const init = binding.path.node.init;
        if (
          !t.isCallExpression(init) ||
          !t.isIdentifier(init.callee, { name: VUE_API.computed })
        )
          continue;
        const [getter] = init.arguments;
        if (!t.isArrowFunctionExpression(getter)) continue;
        if (t.isObjectExpression(getter.body)) {
          adaptObjectRefProperty(body, getter.body);
        } else if (t.isBlockStatement(getter.body)) {
          for (const stmt of getter.body.body) {
            if (
              t.isReturnStatement(stmt) &&
              t.isObjectExpression(stmt.argument)
            )
              adaptObjectRefProperty(body, stmt.argument);
          }
        }
      }
    },
  });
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
  else {
    rules.vueApis.add(VUE_API.h);
    adaptSpreadRefInVueH(body);
  }
}
