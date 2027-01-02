// React hooks rewritten to Vue reactivity: in a component's setup, and as a composable of their own
import type { NodePath } from '@babel/traverse';
import type {
  ArrayPattern,
  BlockStatement,
  CallExpression,
  Expression,
  Identifier,
  LVal,
  ObjectPattern,
  Statement,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

import { KEEP_RETURN_TYPE } from '../codegen.ts';
import { refuse } from '../ledger.ts';

import { REACT_API, isFunctionValue, unwrapCasts } from '../react-shapes.ts';
import { snapshotElementReads } from './element-reads.ts';
import { replaceReads, rewriteSetter } from './dynamic-tag.ts';
import type { IJsxTagRewriter } from './dynamic-tag.ts';
export { replaceReads } from './dynamic-tag.ts';
export type { IJsxTagRewriter } from './dynamic-tag.ts';
import { readMemoDependencies } from './memo-deps.ts';
import { boxHookArguments, dropInlinedLocals } from './reactive-arguments.ts';
import { adaptSpreadRefInVueH, refBox, stateSource } from './ref-box.ts';
import type { IRefSource } from './ref-box.ts';
import { splitReducer } from './reducers.ts';
import { bareHookCalls } from './render-checks.ts';
import { PORT_RUNTIME, VUE_API } from './runtime-names.ts';
import { splitStatePatterns } from './state-patterns.ts';
import { hookMembers, memoParts } from './taken-apart.ts';
import type { IMember } from './taken-apart.ts';

export { hookInputTypes } from './reactive-arguments.ts';
export * from './runtime-names.ts';

import {
  customHookName,
  hookNameOf,
  readContext,
  constDeclaration,
  firstArgument,
  rewriteEffects,
} from './hook-rules.ts';
import type { IHookRules, IReactivity } from './hook-rules.ts';
export {
  BRIDGE_METHOD,
  EFFECT_HOOKS,
  effectArguments,
  customHookName,
  hookNameOf,
  readContext,
  constDeclaration,
} from './hook-rules.ts';
export type { IHookRules, IReactivity, IStateParts } from './hook-rules.ts';

const CURRENT = 'current';

// `refBox` lives in ./ref-box.ts so hooks.ts stays focused on hook rewriting

// A result taken apart by name is one value read over time, where the hook is one that makes it so
function takenApartSource(
  declarator: NodePath<VariableDeclarator>,
  pattern: ArrayPattern | ObjectPattern,
  init: CallExpression,
  rules: IHookRules,
): IRefSource {
  const hook = hookNameOf(init, rules) ?? '';
  const result = declarator.scope.generateUidIdentifier(hook);
  const source = { declarator, name: result.name, id: result, setter: null };
  if (hook === REACT_API.useMemo) {
    const { getter, members } = memoParts(pattern, firstArgument(init, hook));
    return {
      ...source,
      init: rules.reactivity.derive(getter),
      holder: 'local',
      members,
    };
  }
  if (hook === REACT_API.useContext) {
    return {
      ...source,
      init: readContext(init.arguments[0]),
      holder: 'read',
      members: hookMembers(pattern, hook),
    };
  }
  if (customHookName(init, rules) === null)
    return refuse(`${hook} result destructured`);
  return {
    ...source,
    init,
    holder: 'read',
    members: hookMembers(pattern, hook),
  };
}

// Kept apart so `hookSource` stays flat: one branch per plain-identifier hook
function plainHookSource(
  declarator: NodePath<VariableDeclarator>,
  id: Identifier,
  init: CallExpression,
  rules: IHookRules,
): IRefSource {
  const hook = hookNameOf(init, rules);
  const plain = { declarator, name: id.name, id, setter: null };
  if (hook === REACT_API.useMemo) {
    const getter = firstArgument(init, REACT_API.useMemo);
    // The annotation describes the memoized result, while the binding holds a reactive accessor
    if (t.isTSTypeAnnotation(id.typeAnnotation) && isFunctionValue(getter)) {
      id.typeAnnotation.extra = {
        ...id.typeAnnotation.extra,
        [KEEP_RETURN_TYPE]: true,
      };
      getter.returnType ??= id.typeAnnotation;
      id.typeAnnotation = null;
    }
    return { ...plain, init: rules.reactivity.derive(getter), holder: 'local' };
  }
  if (hook === REACT_API.useCallback)
    return { ...plain, init: firstArgument(init, hook), holder: null };
  if (hook === REACT_API.useRef)
    return {
      ...plain,
      // A direct argument may be replaced by a reactive read in the second pass
      get init() {
        return refBox(declarator, id, init);
      },
      holder: null,
    };
  if (hook === REACT_API.useContext)
    return { ...plain, init: readContext(init.arguments[0]), holder: 'read' };
  if (hook === REACT_API.useId) {
    rules.runtime.add(PORT_RUNTIME.id);
    const created = t.callExpression(t.identifier(PORT_RUNTIME.id), []);
    return { ...plain, init: created, holder: null };
  }
  if (customHookName(init, rules) !== null)
    return { ...plain, init, holder: 'read' };
  return refuse(`${hook} in a component: no rule yet`);
}

function rewrapCasts(outer: Expression, inner: Expression): Expression {
  if (t.isTSAsExpression(outer)) {
    return t.tsAsExpression(
      rewrapCasts(outer.expression, inner),
      outer.typeAnnotation,
    );
  }
  if (t.isTSSatisfiesExpression(outer)) {
    return t.tsSatisfiesExpression(
      rewrapCasts(outer.expression, inner),
      outer.typeAnnotation,
    );
  }
  return inner;
}

function hookSource(
  declarator: NodePath<VariableDeclarator>,
  rules: IHookRules,
): IRefSource | null {
  const { id, init: rawInit } = declarator.node;
  if (!rawInit) return null;
  const init = unwrapCasts(rawInit);
  if (!t.isCallExpression(init)) return null;
  const hook = hookNameOf(init, rules);
  if (hook === null) return null;
  if (
    init !== rawInit &&
    hook !== REACT_API.useCallback &&
    hook !== REACT_API.useRef
  )
    return null;
  if (hook === REACT_API.useState) return stateSource(declarator, init, rules);
  if (hook === REACT_API.useReducer) {
    // A reducer is a state, and the dispatch that folds an action into it is declared right after
    const { stateCall, dispatch } = splitReducer(declarator, init);
    const source = stateSource(declarator, stateCall, rules);
    declarator.parentPath.insertAfter(dispatch);
    return source;
  }
  if (t.isArrayPattern(id) || t.isObjectPattern(id)) {
    return takenApartSource(declarator, id, init, rules);
  }
  if (!t.isIdentifier(id)) return refuse(`${hook} result destructured`);
  const source = plainHookSource(declarator, id, init, rules);
  if (init !== rawInit && hook !== REACT_API.useRef)
    return { ...source, init: rewrapCasts(rawInit, source.init) };
  return source;
}

// One instance for the component's life, which a setup that runs once makes a plain const
function unwrapStableRef(
  declarator: NodePath<VariableDeclarator>,
  rules: IHookRules,
): void {
  const { id, init } = declarator.node;
  if (!t.isMemberExpression(init) || init.computed) return;
  if (!t.isIdentifier(init.property, { name: CURRENT })) return;
  const call = init.object;
  if (!t.isCallExpression(call) || hookNameOf(call, rules) !== REACT_API.useRef)
    return;
  const [initial] = call.arguments;
  declarator.node.init = t.isExpression(initial)
    ? initial
    : t.identifier('undefined');
  const [typeArgument] = call.typeParameters?.params ?? [];
  if (typeArgument !== undefined && t.isIdentifier(id)) {
    id.typeAnnotation = t.tsTypeAnnotation(typeArgument);
  }
}

// A non-hook one-argument wrapper (`nativeRef(useRef(null))`) still holds that `useRef` box
function unwrapIdentityRefDeclarator(
  declarator: NodePath<VariableDeclarator>,
  rules: IHookRules,
): void {
  const { init } = declarator.node;
  if (!t.isCallExpression(init) || hookNameOf(init, rules) !== null) return;
  if (init.arguments.length !== 1) return;
  const [inner] = init.arguments;
  if (
    t.isCallExpression(inner) &&
    hookNameOf(inner, rules) === REACT_API.useRef
  )
    declarator.node.init = inner;
}

export function unwrapIdentityRefWrappers(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): void {
  for (const statement of body.get('body')) {
    if (!statement.isVariableDeclaration()) continue;
    for (const declarator of statement.get('declarations'))
      unwrapIdentityRefDeclarator(declarator, rules);
  }
}

function refSources(
  statement: NodePath<Statement>,
  rules: IHookRules,
): IRefSource[] {
  if (!statement.isVariableDeclaration()) return [];
  return statement.get('declarations').flatMap(declarator => {
    unwrapIdentityRefDeclarator(declarator, rules);
    unwrapStableRef(declarator, rules);
    return hookSource(declarator, rules) ?? [];
  });
}

function refuseStrayHooks(
  body: NodePath<BlockStatement>,
  sources: IRefSource[],
  bare: NodePath<CallExpression>[],
  rules: IHookRules,
): void {
  const taken = sources.map(source =>
    source.declarator.node.init
      ? unwrapCasts(source.declarator.node.init)
      : source.declarator.node.init,
  );
  const placed = new Set([...taken, ...bare.map(call => call.node)]);
  body.traverse({
    CallExpression(path) {
      const hook = hookNameOf(path.node, rules);
      // A `use*` name the body itself declares is a value, such as a prop read as a signal
      const { callee } = path.node;
      const isOwn =
        t.isIdentifier(callee) &&
        path.scope.getBinding(callee.name)?.scope === body.scope;
      if (hook !== null && !isOwn && !placed.has(path.node)) {
        refuse(`${hook} outside a top-level declaration`);
      }
    },
  });
}

// A custom hook that reads a parameter over time is handed a getter of the argument
function boxCustomHookArguments(
  body: NodePath<BlockStatement>,
  {
    sources,
    memos,
  }: { sources: IRefSource[]; memos: Map<IRefSource, Statement[]> },
  bare: NodePath<CallExpression>[],
  rules: IHookRules,
): void {
  // The detached template can still read these members even when the script does not
  const memberDeclarations = [...memos.values()].flatMap(statements =>
    statements.flatMap(statement =>
      t.isVariableDeclaration(statement) ? statement.declarations : [],
    ),
  );
  const inlining = {
    inlined: new Set<NodePath>(),
    kept: new Set([
      ...sources.map(s => s.declarator.node),
      ...memberDeclarations,
    ]),
  };
  for (const call of [...sources.map(s => s.declarator.get('init')), ...bare]) {
    if (call.isCallExpression() && customHookName(call.node, rules) !== null) {
      boxHookArguments(call, body.scope, rules.reactivity.box, inlining);
    }
  }
  if (inlining.inlined.size > 0)
    dropInlinedLocals(body.scope, inlining.inlined);
}

// Each member is read off the hook's result. A template reads a top-level ref by its name, though,
// so where it reads by name each one is a memo of its own, handed back to be declared
function rewriteMembers({
  body,
  source: { name, holder, members = [] },
  reactivity,
  isReadByName,
  onJsxTag,
}: {
  body: NodePath<BlockStatement>;
  source: IRefSource;
  reactivity: IReactivity;
  isReadByName: boolean;
  onJsxTag?: IJsxTagRewriter;
}): Statement[] {
  // A memo is declared right here, a custom hook's result is handed over
  const reading = holder === 'local' ? reactivity.local : reactivity.read;
  return members.flatMap(({ local, key, fallback }) => {
    const at = () => {
      const result = reading(t.identifier(name));
      const member = t.memberExpression(
        result,
        t.cloneNode(key),
        t.isNumericLiteral(key),
      );
      const read =
        fallback === undefined
          ? member
          : t.logicalExpression('??', member, t.cloneNode(fallback));
      if (holder === 'read') read.extra = { hookResult: true };
      return read;
    };
    if (!isReadByName) {
      const binding = body.scope.getBinding(local);
      snapshotElementReads(binding, body.scope, at, () =>
        replaceReads(body.scope, local, at, onJsxTag),
      );
      return [];
    }
    if (!t.isIdentifier(reactivity.local(t.identifier(local)), { name: local }))
      replaceReads(
        body.scope,
        local,
        () => reactivity.local(t.identifier(local)),
        onJsxTag,
      );
    body.scope.removeBinding(local);
    return [
      constDeclaration(
        local,
        reactivity.derive(t.arrowFunctionExpression([], at())),
      ),
    ];
  });
}

// Effects and patterns change bindings, so normalize both before collecting reads
function prepareHooks(body: NodePath<BlockStatement>, rules: IHookRules): void {
  rewriteEffects(body, rules);
  splitStatePatterns(
    body,
    call => hookNameOf(call, rules) === REACT_API.useState,
  );
  body.traverse({
    CallExpression(call) {
      if (hookNameOf(call.node, rules) === REACT_API.useMemo)
        readMemoDependencies(call.node);
    },
  });
}

// Kept apart so read rewriting and declarator updates stay separate passes over `sources`
function rewriteSourceReads(
  body: NodePath<BlockStatement>,
  sources: IRefSource[],
  reactivity: IReactivity,
  options: { isReadByName: boolean; onJsxTag?: IJsxTagRewriter },
): { reads: string[]; memos: Map<IRefSource, Statement[]> } {
  const reads: string[] = [];
  const memos = new Map<IRefSource, Statement[]>();
  for (const source of sources) {
    const { name, holder } = source;
    if (holder === null) continue;
    reads.push(name);
    // Svelte's local runes read by their own name, so a JSX tag using one needs no rewrite
    if (!t.isIdentifier(reactivity[holder](t.identifier(name)), { name })) {
      const read = () => reactivity[holder](t.identifier(name));
      snapshotElementReads(body.scope.getBinding(name), body.scope, read, () =>
        replaceReads(body.scope, name, read, options.onJsxTag),
      );
    }
    memos.set(source, rewriteMembers({ body, source, reactivity, ...options }));
  }
  return { reads, memos };
}

function applySourceUpdates(
  body: NodePath<BlockStatement>,
  sources: IRefSource[],
  memos: Map<IRefSource, Statement[]>,
  rules: IHookRules,
): void {
  // A second walk: `setA(b)` drops the call that holds `b`, so every read is rewritten first
  for (const source of sources) {
    const { declarator, name, id, init, setter, isReassigned } = source;
    const passed =
      setter === null ? null : rewriteSetter(body.scope, name, setter, rules);
    declarator.node.id = id;
    declarator.node.init = init;
    const declaration = declarator.parentPath.node;
    if (isReassigned && t.isVariableDeclaration(declaration))
      declaration.kind = 'let';
    const after = [
      ...(memos.get(source) ?? []),
      ...(passed === null ? [] : [passed]),
    ];
    declarator.parentPath.insertAfter(after);
  }
}

// Returns the names now read through the target's reactivity
export function rewriteComponentHooks(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  {
    isReadByName = false,
    onJsxTag,
  }: { isReadByName?: boolean; onJsxTag?: IJsxTagRewriter } = {},
): string[] {
  prepareHooks(body, rules);
  body.scope.crawl();
  const sources = body
    .get('body')
    .flatMap(statement => refSources(statement, rules));
  const bare = bareHookCalls(
    body,
    call => customHookName(call, rules) !== null,
  );
  refuseStrayHooks(body, sources, bare, rules);
  // A dispatch declared above has references the first crawl did not see
  body.scope.crawl();
  const { reads, memos } = rewriteSourceReads(body, sources, rules.reactivity, {
    isReadByName,
    onJsxTag,
  });
  applySourceUpdates(body, sources, memos, rules);
  body.scope.crawl();
  if (rules.vueApis.has(VUE_API.h)) adaptSpreadRefInVueH(body, VUE_API.h);
  boxCustomHookArguments(body, { sources, memos }, bare, rules);
  return reads;
}
