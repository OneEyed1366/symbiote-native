// React hooks as Svelte runes; what crosses a function boundary is a boxed getter, read `.current`
import type { Expression, ObjectExpression, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { refuse } from '../ledger.ts';
import type { IReactivity } from '../vue-sfc/hooks.ts';

export const SVELTE_MODULE = 'svelte';
export const SVELTE_API = { component: 'Component' } as const;
export type ISvelteApi = (typeof SVELTE_API)[keyof typeof SVELTE_API];

const TYPE_APIS: ReadonlySet<ISvelteApi> = new Set([SVELTE_API.component]);
const CURRENT = 'current';
const STATE_RUNE = '$state';
const STATE_RAW = 'raw';
const DERIVED_RUNE = '$derived';
const DERIVED_BY = 'by';

const rune = (name: string, method: string) => t.memberExpression(t.identifier(name), t.identifier(method));

function boxOf(value: Parameters<IReactivity['box']>[0]): ObjectExpression {
  const { body } = value;
  const block = t.isBlockStatement(body) ? body : t.blockStatement([t.returnStatement(body)]);
  return t.objectExpression([t.objectMethod('get', t.identifier(CURRENT), [], block)]);
}

// Runes compile only in `.svelte` and `.svelte.ts`, so a plain module can box but not hold state
export function svelteReactivity({ hasRunes }: { hasRunes: boolean }): IReactivity {
  const runes = (): void => {
    if (!hasRunes) refuse('a stateful custom hook needs a .svelte.ts module: no rule yet');
  };
  return {
    read: (holder: Expression) => t.memberExpression(holder, t.identifier(CURRENT)),
    local: (holder) => holder,
    // React replaces a state and never mutates it, so the state is raw: no deep proxy
    state: ({ value, setter, start }, call) => {
      runes();
      const init = t.callExpression(rune(STATE_RUNE, STATE_RAW), start);
      init.typeParameters = call.typeParameters ?? null;
      return { id: t.identifier(value), init, setter, isReassigned: setter !== null };
    },
    derive: (getter) => {
      runes();
      return t.callExpression(rune(DERIVED_RUNE, DERIVED_BY), [getter]);
    },
    box: boxOf,
    hasEffectHelper: false,
    hasContextConsumer: true,
    derivedType: (type: TSType) => {
      const member = t.tsPropertySignature(t.identifier(CURRENT), t.tsTypeAnnotation(type));
      member.readonly = true;
      return t.tsTypeLiteral([member]);
    },
  };
}

export const svelteImportLines = (apis: ReadonlySet<ISvelteApi>): string[] =>
  frameworkImportLines(apis, TYPE_APIS, SVELTE_MODULE);
