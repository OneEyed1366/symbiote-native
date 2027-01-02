// How a Svelte component spells a React one: markup blocks, `$props()` and runes in the script
import type { NodePath } from '@babel/traverse';
import type { BlockStatement, Expression, ObjectMethod } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import type { IProps, ISfcDialect } from '../vue-sfc/component.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { typeHandlers } from '../vue-tsx/component.ts';
import {
  INDENT,
  KEY_PROP,
  TAG_KIND,
  expressionCode,
  isHostTag,
} from '../vue-sfc/template.ts';
import { exportCallbackRef } from './callback-ref-exports.ts';
import { lowerSvelteChildren } from './children.ts';
import { unmergeSvelteMemoizedRef } from './component-ref.ts';
import {
  componentOpening,
  nativeBagOpening,
  KEY_REFUSAL,
  type INeeds,
} from './opening-tags.ts';
import { renderSvelteSlotFallback } from './slot-fallback.ts';
import {
  lowerRefreshControlAttribute,
  lowerSvelteScrollRenderer,
  renderScrollRefreshControl,
} from './scroll-renderer.ts';
import {
  CHILDREN_PROP,
  declaredComponentProps,
  propGetterOf,
  propsLine,
} from './props.ts';
import {
  SVELTE_API,
  svelteImportLines,
  svelteReactivity,
  type ISvelteApi,
} from './reactivity.ts';

const BRIDGE_MODULE = '@symbiote-native/svelte/native-view-bridge';
// Markup gives an attachment's parameter no type, so it names the node's own
const HOST_NODE = "import('@symbiote-native/svelte').IHostInstance";
// A quoted attribute interpolates `{`, so such a string is written as an expression
const NEEDS_EXPRESSION = /[{"]/;

export const SVELTE_REF_NOTE =
  'a caller takes the forwarded ref with `{@attach}`';

const notes = (props: IProps): string[] =>
  props.refName === null ? [] : [SVELTE_REF_NOTE];

// Builds live getters for destructured props so a headless child passes all props to its parent
function headlessPropsArg(
  props: IProps,
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  needs: INeeds,
): Expression {
  if (
    props.kept.length === 0 &&
    props.childrenName === null &&
    props.restName === null
  ) {
    const name = body.scope.generateUid('props');
    needs.headlessProps = name;
    return t.identifier(name);
  }
  const rest =
    props.restName ?? (needs.attachments = body.scope.generateUid('rest'));
  const getters = props.kept
    .map(propGetterOf)
    .filter((each): each is ObjectMethod => each !== null);
  if (props.childrenName !== null) {
    const read = t.blockStatement([
      t.returnStatement(t.identifier(props.childrenName)),
    ]);
    getters.push(t.objectMethod('get', t.identifier(CHILDREN_PROP), [], read));
  }
  if (getters.length === 0) return t.identifier(rest);
  rules.runtime.add(PORT_RUNTIME.mergeProps);
  return t.callExpression(t.identifier(PORT_RUNTIME.mergeProps), [
    t.identifier(rest),
    t.objectExpression(getters),
  ]);
}

export function svelteSfcDialect(): ISfcDialect {
  const needs: INeeds = {
    bridge: new Set(),
    exportedRefs: new Set(),
    declaredComponentProps: null,
    attachments: null,
    headlessProps: null,
    childrenReader: null,
    forwardedTo: [],
    hasPendingRegistrySlot: false,
    mergedMemoizedRef: null,
    snippets: [],
  };
  const apis = new Set<ISvelteApi>();
  return {
    extension: '.svelte',
    isTemplateUnwrapping: false,
    isTyped: true,
    scriptTag: '<script lang="ts">',
    moduleScriptTag: '<script module lang="ts">',
    // A component compiles runes whatever it holds, so it has nothing to note
    reactivity: () => svelteReactivity(undefined, apis),
    // Read after the markup is written, which is what says whether a rest has to be added
    propsLine: (props, slotName, typing) =>
      propsLine(
        { ...props, restName: props.restName ?? needs.attachments },
        needs.childrenReader ?? slotName,
        typing,
        needs,
      ),
    lowerChildren: (body, props, rules) => {
      needs.hasRef = props.refName !== null;
      needs.declaredComponentProps = declaredComponentProps(body);
      needs.childrenReader = lowerSvelteChildren(body, props, rules);
      needs.hasPendingRegistrySlot = rules.runtime.has(
        PORT_RUNTIME.childElements,
      );
      needs.mergedMemoizedRef = unmergeSvelteMemoizedRef(body, props, rules);
    },
    onHeadless: (props, body, rules) => {
      rules.runtime.add(PORT_RUNTIME.asChild);
      const arg = headlessPropsArg(props, body, rules, needs);
      const args = body.node.extra?.requiresReader
        ? [arg, t.booleanLiteral(true)]
        : [arg];
      body.pushContainer(
        'body',
        t.expressionStatement(
          t.callExpression(t.identifier(PORT_RUNTIME.asChild), args),
        ),
      );
    },
    notes,
    usesDerivedExports: true,
    // A caller reaches a component's exports through `bind:this`
    handOut: handle =>
      handle.keys.length === 0
        ? [
            t.exportNamedDeclaration(
              t.variableDeclaration('const', [
                t.variableDeclarator(
                  t.identifier('current'),
                  t.identifier(handle.name),
                ),
              ]),
            ),
          ]
        : handle.keys.map(key => {
            const local = handle.named.get(key);
            if (local !== undefined) {
              const specifier = t.exportSpecifier(
                t.identifier(local),
                t.identifier(key),
              );
              return t.exportNamedDeclaration(null, [specifier]);
            }
            const method = t.memberExpression(
              t.identifier(handle.name),
              t.identifier(key),
            );
            const exported = t.variableDeclarator(t.identifier(key), method);
            return t.exportNamedDeclaration(
              t.variableDeclaration('const', [exported]),
            );
          }),
    importLines: (_, typeNames) => [
      ...svelteImportLines(apis, typeNames),
      ...(needs.bridge.size === 0
        ? []
        : [
            `import { ${[...needs.bridge].sort().join(', ')} } from '${BRIDGE_MODULE}';`,
          ]),
    ],
    slot: (name, host) => {
      needs.hasPendingRegistrySlot = false;
      host.runtime.add(PORT_RUNTIME.drawNode);
      return `<${PORT_RUNTIME.drawNode} value={${needs.childrenReader ?? name}} />`;
    },
    slotFallback: (expression, host, depth, render) =>
      renderSvelteSlotFallback({
        expression,
        host,
        childrenReader: needs.childrenReader,
        depth,
        render,
      }),
    nodeTypes: [SVELTE_API.snippet],
    rendersExplicitChildren: isHostTag,
    // What a render prop made may be a snippet or data, which the runtime tells apart
    node: (code, host) => {
      host.runtime.add(PORT_RUNTIME.drawNode);
      return [`<${PORT_RUNTIME.drawNode} value={${code}} />`];
    },
    conditional: (lines, condition, depth) => {
      const pad = INDENT.repeat(depth);
      return [
        `${pad}{#if ${condition}}`,
        ...lines.map(line => `${INDENT}${line}`),
        `${pad}{/if}`,
      ];
    },
    each: ({ lines, item, list, key, host, depth }) => {
      const listName = host.hoist(
        host.body.scope.generateUid('items'),
        t.callExpression(t.identifier('$derived'), [list]),
      );
      const keyPart = key === null ? '' : ` (${expressionCode(key)})`;
      const pad = INDENT.repeat(depth);
      return [
        `${pad}{#each ${listName} as ${item}${keyPart}}`,
        ...lines.map(line => `${INDENT}${line}`),
        `${pad}{/each}`,
      ];
    },
    text: code => `{${code}}`,
    jsxAttribute: (name, value, host) =>
      lowerSvelteScrollRenderer(name, value, host, needs.snippets) ??
      lowerRefreshControlAttribute(name, value, host),
    attribute: (name, value, host) => {
      if (name === CHILDREN_PROP && value.extra?.pageItems) {
        host.runtime.add(PORT_RUNTIME.drawData);
        host.runtime.add(PORT_RUNTIME.drawNode);
        host.runtime.add(PORT_RUNTIME.pageSnippet);
        const items = host.hoist(
          host.body.scope.generateUid('items'),
          t.callExpression(t.identifier('$derived'), [value]),
        );
        const snippet = host.body.scope.generateUid('pages');
        // `children` можно вызвать как слот и перечислить по ключам до первого рендера
        needs.snippets.push(
          `{#snippet ${snippet}()}<DrawNode value={${items}} />{/snippet}`,
        );
        return `children={pageSnippet(${snippet}, () => ${items})}`;
      }
      if (name === KEY_PROP)
        return t.isStringLiteral(value) ? '' : refuse(KEY_REFUSAL);
      const isPlainString =
        t.isStringLiteral(value) && !NEEDS_EXPRESSION.test(value.value);
      if (
        t.isTSAsExpression(value) ||
        ((t.isArrowFunctionExpression(value) ||
          t.isFunctionExpression(value)) &&
          value.params.some(
            param => t.isIdentifier(param) && param.typeAnnotation,
          ))
      )
        return `${name}={${printCode(value)}}`;
      return isPlainString
        ? `${name}="${value.value}"`
        : `${name}={${expressionCode(value)}}`;
    },
    hostRef: (name, host) => {
      const isMerged = name === host.mergedRef;
      if (isMerged && !needs.exportedRefs.has(name)) {
        needs.exportedRefs.add(name);
        exportCallbackRef(name, host);
      }
      const guard = isMerged ? '' : `if (${name}.current === node) `;
      const cleanup = ` return () => { ${guard}${name}.current = null; };`;
      return `{@attach (node: ${HOST_NODE}) => { ${name}.current = node;${cleanup} }}`;
    },
    childRef: name => `bind:this={${name}.current}`,
    spread: code => `{...${code}}`,
    element: (element, tag, host) => {
      if (renderScrollRefreshControl(element, tag, host)) {
        needs.hasClonedRefreshControl = true;
        needs.refreshRuntime = host.runtime;
      }
      if (tag.propsType) typeHandlers(element, tag.propsType);
      const component = componentOpening(element, tag, host, needs);
      if (component !== null) return component;
      // A handler in the bag gets no type from the tag, so the spec's is written on it
      const spec = tag.kind === TAG_KIND.native ? tag : null;
      return nativeBagOpening(element, spec?.viewName ?? null, host, needs);
    },
    // The root sits one level in, where Svelte markup starts at the margin
    wrap: lines => {
      const extra =
        needs.childrenReader !== null && needs.hasPendingRegistrySlot
          ? [
              `{#if typeof ${needs.childrenReader} === 'function'}{@render ${needs.childrenReader}()}{/if}`,
            ]
          : [];
      return `${[...needs.snippets, ...lines.map(line => line.slice(INDENT.length)), ...extra].join('\n')}\n`;
    },
  };
}
