// How a Svelte component spells a React one: markup blocks, `$props()` and runes in the script
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  JSXElement,
  ObjectMethod,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, stripExpressionTypes } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import type { IProps, ISfcDialect } from '../vue-sfc/component.ts';
import { CHOSEN_VIEW_ATTRIBUTE } from '../vue-sfc/chosen-views.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { takeAttributes } from '../vue-sfc/host-refs.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { typeHandlers } from '../vue-tsx/component.ts';
import {
  INDENT,
  KEY_PROP,
  TAG_KIND,
  attributeValue,
  expressionCode,
  hasForwardedRef,
  isHostTag,
  isRefAttribute,
  renderAttributes,
  spreadsName,
  type ITemplateHost,
} from '../vue-sfc/template.ts';
import { lowerSvelteChildren } from './children.ts';
import {
  CHILDREN_PROP,
  collectForwardedProps,
  declaredComponentProps,
  propsLine,
  type IPropsNeeds,
} from './props.ts';
import {
  SVELTE_API,
  svelteImportLines,
  svelteReactivity,
  type ISvelteApi,
} from './reactivity.ts';

const BRIDGE_MODULE = '@symbiote-native/svelte/native-view-bridge';
const HOST_PROPS = 'hostProps';
const DYNAMIC_ELEMENT = 'svelte:element';
// Markup gives an attachment's parameter no type, so it names the node's own
const HOST_NODE = "import('@symbiote-native/svelte').IHostInstance";
const KEY_REFUSAL = 'key outside a list has no Svelte attribute';
// A quoted attribute interpolates `{`, so such a string is written as an expression
const NEEDS_EXPRESSION = /[{"]/;
const FORWARD_ATTACHMENTS = 'forwardAttachments';
const ATTACHMENTS_PROP = 'attachments';
const COMPONENT_TAG = /^[A-Z]/;

export const SVELTE_REF_NOTE =
  'a caller takes the forwarded ref with `{@attach}`';

const notes = (props: IProps): string[] =>
  props.refName === null ? [] : [SVELTE_REF_NOTE];

// What the component's script has to bring in or take as a prop for the markup written so far
type INeeds = IPropsNeeds & {
  bridge: Set<string>;
  attachments: string | null;
  childrenReader: string | null;
  hasPendingRegistrySlot: boolean;
  snippets: string[];
};

// Reads one destructured prop entry as a live getter so a headless child shares current values
function propGetterOf(entry: IProps['kept'][number]): ObjectMethod | null {
  if (!t.isObjectProperty(entry)) return null;
  if (!t.isIdentifier(entry.key) && !t.isStringLiteral(entry.key)) return null;
  const binding = t.isAssignmentPattern(entry.value)
    ? entry.value.left
    : entry.value;
  if (!t.isIdentifier(binding)) return null;
  return t.objectMethod(
    'get',
    entry.key,
    [],
    t.blockStatement([t.returnStatement(t.identifier(binding.name))]),
  );
}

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

// A caller's attachments arrive among the rest props, and run only on the element that takes them
function attachmentForward(host: ITemplateHost, needs: INeeds): string {
  needs.bridge.add(FORWARD_ATTACHMENTS);
  if (host.restName === null) needs.attachments = ATTACHMENTS_PROP;
  return ` {@attach ${FORWARD_ATTACHMENTS}(() => ${host.restName ?? ATTACHMENTS_PROP})}`;
}

// A forwarded ref arrives directly or merged into the component's own ref box
const carriesForwardedRef = (
  element: JSXElement,
  host: ITemplateHost,
): boolean =>
  hasForwardedRef(element, host.refName) ||
  hasForwardedRef(element, host.mergedRef ?? null);

// A spread hands them on to a component, a host tag without one needs them forwarded
function taggedForward(
  element: JSXElement,
  name: string,
  host: ITemplateHost,
  needs: INeeds,
): string {
  if (
    !carriesForwardedRef(element, host) ||
    spreadsName(element, host.restName)
  )
    return '';
  if (COMPONENT_TAG.test(name))
    return refuse('a ref forwarded to a component without the rest spread');
  return attachmentForward(host, needs);
}

// The element's attributes as one object, in the order JSX wrote them
// A bag writes attributes only, so a ref the component keeps goes beside it as an attachment
function propBag(
  element: JSXElement,
  host: ITemplateHost,
): { code: string; kept: string } {
  const { rest, taken } = takeAttributes(element, attribute => {
    const value = isRefAttribute(attribute) ? attributeValue(attribute) : null;
    return t.isIdentifier(value) && host.localRefs.has(value.name);
  });
  const kept = taken.map(attribute => {
    const value = attributeValue(attribute);
    return t.isIdentifier(value)
      ? ` ${host.dialect.hostRef(value.name, host)}`
      : '';
  });
  const bag = t.objectExpression(renderProps(rest, host.refName));
  return { code: printCode(stripExpressionTypes(bag)), kept: kept.join('') };
}

// Svelte's own spread on a host tag drops what a handler returns and binds any `on...` key
function bagOpening(
  element: JSXElement,
  name: string,
  host: ITemplateHost,
  needs: INeeds,
): string {
  const hasKey = element.openingElement.attributes.some(
    each =>
      t.isJSXAttribute(each) &&
      t.isJSXIdentifier(each.name, { name: KEY_PROP }),
  );
  if (hasKey) return refuse(KEY_REFUSAL);
  const isRestSpread = spreadsName(element, host.restName);
  // The bag writes no attachment, so those riding in the rest need their own
  const hasRef = carriesForwardedRef(element, host);
  const forward = isRestSpread || hasRef ? attachmentForward(host, needs) : '';
  const { code, kept } = propBag(element, host);
  return `${name} p={${code}}${kept}${forward}`;
}

// A dynamic tag takes a mixed-case native view name, its props through an attachment
function nativeOpening(
  element: JSXElement,
  viewName: string | null,
  host: ITemplateHost,
): string {
  // A view picked at run time came as an attribute, which is the tag and no prop
  const { rest, taken } = takeAttributes(
    element,
    each => each.name.name === CHOSEN_VIEW_ATTRIBUTE,
  );
  const [picked] = taken.map(attributeValue);
  const view =
    viewName === null && picked ? expressionCode(picked) : `'${viewName}'`;
  const { code, kept } = propBag(rest, host);
  return `${DYNAMIC_ELEMENT} this={${view}} {@attach ${HOST_PROPS}(${code})}${kept}`;
}

export function svelteSfcDialect(): ISfcDialect {
  const needs: INeeds = {
    bridge: new Set(),
    declaredComponentProps: null,
    attachments: null,
    headlessProps: null,
    childrenReader: null,
    forwardedTo: [],
    hasPendingRegistrySlot: false,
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
      needs.declaredComponentProps = declaredComponentProps(body);
      needs.childrenReader = lowerSvelteChildren(body, props, rules);
      needs.hasPendingRegistrySlot = rules.runtime.has(
        PORT_RUNTIME.childElements,
      );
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
      handle.keys.map(key => {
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
    importLines: () => [
      ...svelteImportLines(apis),
      ...(needs.bridge.size === 0
        ? []
        : [
            `import { ${[...needs.bridge].sort().join(', ')} } from '${BRIDGE_MODULE}';`,
          ]),
    ],
    slot: name => {
      needs.hasPendingRegistrySlot = false;
      return `{@render ${needs.childrenReader ?? name}?.()}`;
    },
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
    text: code => `{${code}}`,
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
      if (name === KEY_PROP) return refuse(KEY_REFUSAL);
      const isPlainString =
        t.isStringLiteral(value) && !NEEDS_EXPRESSION.test(value.value);
      return isPlainString
        ? `${name}="${value.value}"`
        : `${name}={${expressionCode(value)}}`;
    },
    hostRef: name =>
      `{@attach (node: ${HOST_NODE}) => { ${name}.current = node; }}`,
    childRef: name => `bind:this={${name}.current}`,
    spread: code => `{...${code}}`,
    element: (element, tag, host) => {
      if (tag.kind === TAG_KIND.component && !tag.isView) {
        const hasSpread = element.openingElement.attributes.some(each =>
          t.isJSXSpreadAttribute(each),
        );
        if (hasSpread && !COMPONENT_TAG.test(tag.name)) {
          return {
            open: bagOpening(element, tag.name, host, needs),
            close: tag.name,
          };
        }
        if (hasSpread) collectForwardedProps(element, tag.name, host, needs);
        const attributes = renderAttributes(element, host);
        const forward = taggedForward(element, tag.name, host, needs);
        return { open: `${tag.name}${attributes}${forward}`, close: tag.name };
      }
      needs.bridge.add(HOST_PROPS);
      // A handler in the bag gets no type from the tag, so the spec's is written on it
      const spec = tag.kind === TAG_KIND.native ? tag : null;
      if (spec?.propsType) typeHandlers(element, spec.propsType);
      const opening = nativeOpening(element, spec?.viewName ?? null, host);
      // The prop bag writes attributes only, so the attachments need one of their own
      const forward = carriesForwardedRef(element, host)
        ? attachmentForward(host, needs)
        : '';
      return { open: `${opening}${forward}`, close: DYNAMIC_ELEMENT };
    },
    // The root sits one level in, where Svelte markup starts at the margin
    wrap: lines => {
      const extra =
        needs.childrenReader !== null && needs.hasPendingRegistrySlot
          ? [`{@render ${needs.childrenReader}?.()}`]
          : [];
      return `${[...needs.snippets, ...lines.map(line => line.slice(INDENT.length)), ...extra].join('\n')}\n`;
    },
  };
}
