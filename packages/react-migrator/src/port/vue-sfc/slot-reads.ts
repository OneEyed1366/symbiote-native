// `children` read as data is what the default slot draws, as React hands over the elements
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  Node,
  ObjectProperty,
  RestElement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { VUE_API } from './runtime-names.ts';
import type { IVueApi } from './runtime-names.ts';
import { isNullish } from './template.ts';
import { readsOf } from './whole-props.ts';

const SLOTS = 'slots';

export const slotCall = (slots: string): Expression =>
  t.optionalCallExpression(
    t.memberExpression(t.identifier(slots), t.identifier('default')),
    [],
    true,
  );

// `{children}`, `{x && children}` and `{x ? children : null}` draw the slot where they stand
function isDrawn(path: NodePath, component: Node): boolean {
  const { parentPath: parent, node } = path;
  if (parent === null) return false;
  if (parent.isReturnStatement())
    return parent.getFunctionParent()?.node === component;
  if (parent.isJSXExpressionContainer())
    return !parent.parentPath.isJSXAttribute();
  const isGuarded =
    parent.isLogicalExpression({ operator: '&&' }) &&
    parent.node.right === node;
  const isChosen =
    parent.isConditionalExpression() &&
    parent.node.consequent === node &&
    isNullish(parent.node.alternate);
  return (isGuarded || isChosen) && isDrawn(parent, component);
}

type IScript = {
  fn: NodePath<IFunction>;
  body: NodePath<BlockStatement>;
  vueApis: Set<IVueApi>;
};

function declareHeld(
  { body, vueApis }: IScript,
  name: string,
  api: IVueApi,
): void {
  vueApis.add(api);
  const held = t.variableDeclarator(
    t.identifier(name),
    t.callExpression(t.identifier(api), []),
  );
  body.unshiftContainer('body', t.variableDeclaration('const', [held]));
}

// A script setup has no rest of its own: `useAttrs` holds it, and Vue tracks its reads.
// A rest that is only spread on needs none, `$attrs` does that by itself
function lowerRestReads(script: IScript, restName: string): void {
  const { fn } = script;
  fn.scope.crawl();
  const reads = fn.scope.getBinding(restName)?.referencePaths ?? [];
  if (reads.every(each => each.parentPath?.isJSXSpreadAttribute())) return;
  const [pattern] = fn.node.params;
  if (!t.isObjectPattern(pattern)) return;
  // The parameter lets the name go, so the script can declare it
  for (const each of pattern.properties) {
    if (t.isRestElement(each))
      each.argument = t.identifier(fn.scope.generateUid(restName));
  }
  fn.scope.crawl();
  declareHeld(script, restName, VUE_API.useAttrs);
}

export function restChildReads(
  fn: NodePath<IFunction>,
  props: IHeld,
): NodePath[] {
  if (props.childrenName !== null || props.restName === null) return [];
  const binding = fn.scope.getBinding(props.restName);
  if (!binding?.constant) return [];
  return (readsOf(binding.referencePaths).get('children') ?? []).flatMap(
    ({ parentPath }) => (parentPath === null ? [] : [parentPath]),
  );
}

function lowerSlotReads(script: IScript, props: IHeld): void {
  const { fn } = script;
  fn.scope.crawl();
  const reads =
    props.childrenName === null
      ? restChildReads(fn, props)
      : (fn.scope.getBinding(props.childrenName)?.referencePaths ?? []).filter(
          each => !isDrawn(each, fn.node),
        );
  if (reads.length === 0) return;
  const slots = fn.scope.hasBinding(SLOTS)
    ? fn.scope.generateUid(SLOTS)
    : SLOTS;
  for (const read of reads) read.replaceWith(slotCall(slots));
  declareHeld(script, slots, VUE_API.useSlots);
}

type IHeld = {
  childrenName: string | null;
  restName: string | null;
  kept: (ObjectProperty | RestElement)[];
};
type IHolder = { isChildrenSlot?: boolean; restAttrs?: string };

// The default slot and the rest are read from what Vue holds outside `defineProps`.
// Then tsc passes a parameter nothing reads, not the `const` a Vue script makes of it
export function settleProps(
  script: IScript,
  props: IHeld,
  dialect: IHolder,
): void {
  if (dialect.isChildrenSlot) lowerSlotReads(script, props);
  // Vue only: a Svelte rest would take back a name the pattern let go
  if (dialect.restAttrs === undefined) return;
  if (props.restName !== null) lowerRestReads(script, props.restName);
  const { scope } = script.fn;
  scope.crawl();
  const isRead = (name: string) => scope.getBinding(name)?.referenced !== false;
  props.kept = props.kept.filter(
    each =>
      t.isRestElement(each) ||
      Object.keys(t.getBindingIdentifiers(each)).some(isRead),
  );
}
