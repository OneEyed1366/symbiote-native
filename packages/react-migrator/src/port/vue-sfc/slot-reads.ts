// `children` read as data is what the default slot draws, as React hands over the elements
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  Node,
  ObjectPattern,
  ObjectProperty,
  RestElement,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API, REACT_MODULE } from '../react-shapes.ts';
import { VUE_API } from './runtime-names.ts';
import type { IVueApi } from './runtime-names.ts';
import { isNullish } from './template.ts';
import { readsOf } from './whole-props.ts';
import {
  VUE_ADAPTER_MODULE,
  adapterTypeLocals,
  expandAdapterOmit,
} from './adapter-omit.ts';
import { withoutRefType } from './indexed-props.ts';

export { withoutRefType };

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
  holdsAttrsRest?: boolean;
};

function declareHeld({ body, vueApis }: IScript, name: string, api: IVueApi) {
  vueApis.add(api);
  const held = t.variableDeclarator(
    t.identifier(name),
    t.callExpression(t.identifier(api), []),
  );
  body.unshiftContainer('body', t.variableDeclaration('const', [held]));
  return held;
}

export function restPropsType(
  pattern: ObjectPattern,
  programBody?: readonly Statement[],
) {
  const annotation = pattern.typeAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return null;
  const omitted = pattern.properties.flatMap(each => {
    if (!t.isObjectProperty(each) || each.computed) return [];
    if (t.isIdentifier(each.key)) return [each.key.name];
    return t.isStringLiteral(each.key) ? [each.key.value] : [];
  });
  const type = withoutRefType(t.cloneNode(annotation.typeAnnotation, true));
  if (omitted.length === 0) return type;
  const omit = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([
      type,
      t.tsUnionType(omitted.map(key => t.tsLiteralType(t.stringLiteral(key)))),
    ]),
  );
  const expanded = programBody
    ? expandAdapterOmit(
        omit,
        adapterTypeLocals(programBody, VUE_ADAPTER_MODULE),
      )
    : omit;
  return t.tsTypeReference(
    t.identifier('Partial'),
    t.tsTypeParameterInstantiation([expanded]),
  );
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
  const held = declareHeld(script, restName, VUE_API.useAttrs);
  script.holdsAttrsRest = true;
  if (!t.isIdentifier(held.id)) return;
  const program = script.fn.scope.getProgramParent();
  const body = program?.path.isProgram() ? program.path.node.body : undefined;
  const type = restPropsType(pattern, body);
  if (type) held.id.typeAnnotation = t.tsTypeAnnotation(type);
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

// Vue resolves bare template identifiers on the instance, while Metro defines this flag in script
function bindDevFlag({ body, fn }: IScript): void {
  const flag = '__DEV__';
  let local: string | undefined;
  body.traverse({
    ReturnStatement(returned) {
      if (returned.getFunctionParent() !== fn) return;
      returned.traverse({
        ReferencedIdentifier(path) {
          if (path.node.name !== flag || path.scope.getBinding(flag)) return;
          local ??= body.scope.generateUid('isDev');
          path.replaceWith(t.identifier(local));
        },
      });
    },
  });
  if (!local) return;
  body.unshiftContainer(
    'body',
    t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier(local), t.identifier(flag)),
    ]),
  );
}

function lowerSlotReads(script: IScript, props: IHeld): void {
  const { fn } = script;
  fn.scope.crawl();
  const reads =
    props.childrenName === null
      ? restChildReads(fn, props)
      : (fn.scope.getBinding(props.childrenName)?.referencePaths ?? []).filter(
          each => {
            if (isDrawn(each, fn.node)) return false;
            // Hook rewriting discards the dependency array when it unwraps `useCallback`
            const array = each.parentPath;
            if (!array?.isArrayExpression() || array.key !== 1) return true;
            const call = array.parentPath;
            return !(
              call.isCallExpression() &&
              call
                .get('callee')
                .referencesImport(REACT_MODULE, REACT_API.useCallback)
            );
          },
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
  if (dialect.isChildrenSlot) {
    bindDevFlag(script);
    lowerSlotReads(script, props);
  }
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
