// React hooks as Svelte runes; what crosses a function boundary is a boxed getter, read `.current`
import type { Expression, ObjectExpression, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { drawnElementType, importedType } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import type { IReactivity } from '../vue-sfc/hooks.ts';

export const SVELTE_MODULE = 'svelte';
export const SVELTE_API = {
  component: 'Component',
  snippet: 'Snippet',
} as const;
export type ISvelteApi = (typeof SVELTE_API)[keyof typeof SVELTE_API];

const TYPE_APIS: ReadonlySet<ISvelteApi> = new Set([
  SVELTE_API.component,
  SVELTE_API.snippet,
]);
const CURRENT = 'current';
const STATE_RUNE = '$state';
const STATE_RAW = 'raw';
const DERIVED_RUNE = '$derived';
const DERIVED_BY = 'by';

const rune = (name: string, method: string) =>
  t.memberExpression(t.identifier(name), t.identifier(method));

function boxOf(value: Parameters<IReactivity['box']>[0]): ObjectExpression {
  const { body } = value;
  const block = t.isBlockStatement(body)
    ? body
    : t.blockStatement([t.returnStatement(body)]);
  const getter = t.objectMethod('get', t.identifier(CURRENT), [], block);
  getter.returnType = value.returnType;
  return t.objectExpression([getter]);
}

// Runes compile only in `.svelte` and `.svelte.ts`: `onRune` tells a module it needs that name
export function svelteReactivity(
  onRune: () => void = () => undefined,
  apis: Set<ISvelteApi> = new Set(),
): IReactivity {
  const snippetType = () => {
    apis.add(SVELTE_API.snippet);
    return t.tsTypeReference(t.identifier(SVELTE_API.snippet));
  };
  return {
    elementType: () => t.tsUnionType([snippetType(), drawnElementType()]),
    childType: () => t.tsUnionType([snippetType(), t.tsUndefinedKeyword()]),
    read: (holder: Expression) =>
      t.memberExpression(holder, t.identifier(CURRENT)),
    local: holder => holder,
    // React replaces a state and never mutates it, so the state is raw: no deep proxy
    state: ({ value, setter, start }, call) => {
      onRune();
      const init = t.callExpression(rune(STATE_RUNE, STATE_RAW), start);
      init.typeParameters = call.typeParameters ?? null;
      return {
        id: t.identifier(value),
        init,
        setter,
        isReassigned: setter !== null,
      };
    },
    derive: getter => {
      onRune();
      return t.callExpression(rune(DERIVED_RUNE, DERIVED_BY), [getter]);
    },
    box: boxOf,
    componentType: props =>
      importedType(SVELTE_MODULE, SVELTE_API.component, props),
    hasContextConsumer: true,
    isChildrenProp: true,
    hasChildRegistry: true,
    hasChildReads: true,
    hasTypedElements: true,
    hostAdapter: '@symbiote-native/svelte',
    derivedType: (type: TSType) => {
      const member = t.tsPropertySignature(
        t.identifier(CURRENT),
        t.tsTypeAnnotation(type),
      );
      member.readonly = true;
      return t.tsTypeLiteral([member]);
    },
    valueType: derived =>
      t.tsIndexedAccessType(derived, t.tsLiteralType(t.stringLiteral(CURRENT))),
  };
}

export const svelteImportLines = (apis: ReadonlySet<ISvelteApi>): string[] =>
  frameworkImportLines(apis, TYPE_APIS, SVELTE_MODULE);
