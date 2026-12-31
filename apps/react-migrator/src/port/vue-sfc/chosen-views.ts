// A tag picked between native specs, as a picker does by `mode`, is a native view
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { typeChosenHandlers } from '../native-handler-types.ts';
import { refuse } from '../ledger.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { memoValue } from './markup-locals.ts';
import { TAG_KIND } from './template.ts';
import type { ITemplateHost } from './template.ts';

type ITagOf = ITemplateHost['tagOf'];

// `override || Spec`, where a caller may put another view in the spec's place
const fallbackOf = (node: Expression) =>
  t.isLogicalExpression(node) && node.operator !== '&&' ? node : null;

// The caller's override is a view name already, so only the fallback has to be a spec
function branches(
  node: Expression,
  options = { acceptsOverride: true },
): Expression[] {
  if (t.isConditionalExpression(node)) {
    return [
      ...branches(node.consequent, options),
      ...branches(node.alternate, options),
    ];
  }
  const fallback = options.acceptsOverride ? fallbackOf(node) : null;
  return fallback === null ? [node] : branches(fallback.right, options);
}

function spellViews(
  node: Expression,
  views: ReadonlyMap<Expression, string>,
): Expression {
  const view = views.get(node);
  if (view !== undefined) return t.stringLiteral(view);
  const fallback = fallbackOf(node);
  if (fallback !== null) fallback.right = spellViews(fallback.right, views);
  if (!t.isConditionalExpression(node)) return node;
  node.consequent = spellViews(node.consequent, views);
  node.alternate = spellViews(node.alternate, views);
  return node;
}

type IChoiceSite = {
  fn: NodePath<IFunction>;
  react: IReactBindings;
  tagOf: ITagOf;
  keepsReactComponents?: boolean;
};

type ILookup = {
  body: NodePath<BlockStatement>;
  site: IChoiceSite;
  isNamed: boolean;
};

// Keep the mapping separate from recognition of the local's declaration and JSX uses
function nativeChoices(
  value: Expression,
  site: IChoiceSite,
): ReadonlyMap<Expression, string> {
  const leaves = branches(value);
  const views = new Map<Expression, string>();
  for (const leaf of leaves) {
    if (!t.isIdentifier(leaf)) continue;
    const tag = site.tagOf(t.jsxIdentifier(leaf.name));
    if (tag.kind === TAG_KIND.native) views.set(leaf, tag.viewName);
  }
  const isMixed = views.size !== 0 && views.size !== leaves.length;
  if (isMixed && !site.keepsReactComponents)
    refuse('a tag picked between a view and another value');
  return views;
}

export const VIEW_NAME_QUERY = 'viewNameQuery';

function lowerOverride(
  choice: NonNullable<ReturnType<typeof fallbackOf>>,
  uses: NodePath[],
  site: IChoiceSite,
): void {
  const { left, right } = choice;
  if (!t.isTSAsExpression(left)) return;
  const type = left.typeAnnotation;
  choice.left = left.expression;
  if (
    !site.keepsReactComponents ||
    !t.isIdentifier(right) ||
    !t.isOptionalMemberExpression(left.expression)
  )
    return;
  if (
    !t.isTSUnionType(type) ||
    type.types.length !== 2 ||
    !uses.every(use => use.isJSXIdentifier())
  )
    return;
  const [query, other] = type.types.filter(
    part => !t.isTSUndefinedKeyword(part),
  );
  if (other) return;
  if (
    !t.isTSTypeQuery(query) ||
    !t.isIdentifier(query.exprName, { name: right.name })
  )
    return;
  query.extra = { ...query.extra, [VIEW_NAME_QUERY]: true };
  choice.left = left;
}

// The local a statement declares as a tag picked between views, null for any other statement
function chosenTag(
  statement: Statement,
  { body, site, isNamed }: ILookup,
): [string, boolean] | null {
  if (!t.isVariableDeclaration(statement, { kind: 'const' })) return null;
  const [declarator] = statement.declarations;
  if (!declarator?.init || !t.isIdentifier(declarator.id)) return null;
  const value = memoValue(declarator.init, site.react);
  const fallback = fallbackOf(value);
  const uses = body.scope.getBinding(declarator.id.name)?.referencePaths ?? [];
  const isChoice = fallback !== null || t.isConditionalExpression(value);
  if (!isChoice || !uses.some(use => use.isJSXIdentifier())) return null;
  const views = nativeChoices(value, site);
  if (views.size === 0) return null;
  if (fallback) lowerOverride(fallback, uses, site);
  const isOnlyNative = branches(value, { acceptsOverride: false }).every(leaf =>
    views.has(leaf),
  );
  if (isOnlyNative) typeChosenHandlers(uses, views, site);
  if (isNamed) spellViews(value, views);
  return [declarator.id.name, isOnlyNative];
}

const CHOSEN_VIEW_TAG = 'chosen-view';
export const CHOSEN_VIEW_ATTRIBUTE = 'this';

// A dynamic tag takes the picked name as an expression, which a read of a derived value can be
export function pickViewsByAttribute(
  fn: NodePath<IFunction>,
  tagOf: ITagOf,
): void {
  fn.traverse({
    JSXElement({ node }) {
      const { openingElement, closingElement } = node;
      const tag = tagOf(openingElement.name);
      if (tag.kind !== TAG_KIND.component || !tag.isView) return;
      const picked = t.jsxExpressionContainer(t.identifier(tag.name));
      const view = t.jsxAttribute(
        t.jsxIdentifier(CHOSEN_VIEW_ATTRIBUTE),
        picked,
      );
      openingElement.attributes.unshift(view);
      openingElement.name = t.jsxIdentifier(CHOSEN_VIEW_TAG);
      if (closingElement)
        closingElement.name = t.jsxIdentifier(CHOSEN_VIEW_TAG);
    },
  });
}

// The resolver to use from here on, which calls such a tag a view, so its ref holds the node.
// `isNamed` writes the view names where nothing else declares the spec's local
export function lowerViewChoices(site: IChoiceSite, isNamed: boolean): ITagOf {
  const { fn, tagOf } = site;
  const body = fn.get('body');
  if (!body.isBlockStatement()) return tagOf;
  body.scope.crawl();
  const chosen = new Map<string, boolean>();
  const collectBlock = (block: NodePath<BlockStatement>) => {
    const lookup = { body: block, site, isNamed };
    for (const statement of block.node.body) {
      const choice = chosenTag(statement, lookup);
      if (choice !== null) chosen.set(choice[0], choice[1]);
    }
  };
  collectBlock(body);
  body.traverse({
    BlockStatement(path) {
      collectBlock(path);
    },
  });
  return name => {
    const tag = tagOf(name);
    if (tag.kind !== TAG_KIND.component) return tag;
    const isOnlyNative = chosen.get(tag.name);
    const isChosen = isOnlyNative !== undefined || tag.name === CHOSEN_VIEW_TAG;
    return isChosen ? { ...tag, isView: true, isOnlyNative } : tag;
  };
}
