// React hooks as Svelte runes; what crosses a function boundary is a boxed getter, read `.current`
import type { Expression, ObjectExpression, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { drawnElementType, importedType } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { preserveDerivedContext } from './derived-context.ts';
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

const METHOD_KIND = 'method';

const isCallbackProperty = (
  prop: ObjectExpression['properties'][number],
): boolean =>
  (t.isObjectProperty(prop) &&
    !prop.computed &&
    (t.isArrowFunctionExpression(prop.value) ||
      t.isFunctionExpression(prop.value))) ||
  (t.isObjectMethod(prop) && !prop.computed && prop.kind === METHOD_KIND);

function tryRewriteHandlerObject(
  body: ObjectExpression,
): ObjectExpression | null {
  if (!body.properties.some(isCallbackProperty)) return null;
  const properties: ObjectExpression['properties'] = [];
  for (const prop of body.properties) {
    if (isCallbackProperty(prop)) {
      properties.push(prop);
      continue;
    }
    if (t.isObjectMethod(prop) && prop.kind !== METHOD_KIND) {
      properties.push(prop);
      continue;
    }
    if (!t.isObjectProperty(prop) || prop.computed) return null;
    if (!t.isExpression(prop.key) || !t.isExpression(prop.value)) return null;
    const key = t.isIdentifier(prop.key)
      ? t.identifier(prop.key.name)
      : t.cloneNode(prop.key, true);
    properties.push(
      t.objectMethod(
        'get',
        key,
        [],
        t.blockStatement([t.returnStatement(prop.value)]),
      ),
    );
  }
  return t.objectExpression(properties);
}

function boxOf(value: Parameters<IReactivity['box']>[0]): ObjectExpression {
  const { body } = value;
  // A getter loses the listener's contextual parameter types, the closure reads live state itself
  if (t.isArrowFunctionExpression(body) || t.isFunctionExpression(body))
    return t.objectExpression([t.objectProperty(t.identifier(CURRENT), body)]);
  if (t.isObjectExpression(body)) {
    const rewritten = tryRewriteHandlerObject(body);
    if (rewritten)
      return t.objectExpression([
        t.objectProperty(t.identifier(CURRENT), rewritten),
      ]);
  }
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
    childType: () =>
      t.tsUnionType([
        snippetType(),
        drawnElementType(),
        t.tsArrayType(t.tsUnionType([snippetType(), drawnElementType()])),
        t.tsUndefinedKeyword(),
        t.tsStringKeyword(),
        t.tsNullKeyword(),
        t.tsBooleanKeyword(),
        t.tsNumberKeyword(),
        t.tsBigIntKeyword(),
      ]),
    childSlotType: snippetType,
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
      preserveDerivedContext(getter, true);
      return t.callExpression(rune(DERIVED_RUNE, DERIVED_BY), [getter]);
    },
    box: boxOf,
    componentType: props =>
      importedType(SVELTE_MODULE, SVELTE_API.component, props),
    // Каст хост-компонента: `svelte2tsx` проверяет `props` строже, чем JSX в React
    componentCastType: props =>
      importedType(
        SVELTE_MODULE,
        SVELTE_API.component,
        t.tsIntersectionType([
          t.tsTypeReference(
            t.identifier('Partial'),
            t.tsTypeParameterInstantiation([props]),
          ),
          t.tsTypeReference(
            t.identifier('Record'),
            t.tsTypeParameterInstantiation([
              t.tsStringKeyword(),
              t.tsUnknownKeyword(),
            ]),
          ),
        ]),
      ),
    hasContextConsumer: true,
    isChildrenProp: true,
    isRefProp: true,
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

export const svelteImportLines = (
  apis: ReadonlySet<ISvelteApi>,
  typeNames?: ReadonlySet<string>,
): string[] => {
  const used = typeNames
    ? new Set(
        [...apis].filter(name => !TYPE_APIS.has(name) || typeNames.has(name)),
      )
    : apis;
  return frameworkImportLines(used, TYPE_APIS, SVELTE_MODULE);
};
