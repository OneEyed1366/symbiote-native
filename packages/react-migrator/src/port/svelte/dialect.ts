// How a Svelte component spells a React one: markup blocks, `$props()` and runes in the script
import type { JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, shorthandProperty, stripExpressionTypes } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { stripPatternTypes } from '../vue-sfc/component.ts';
import type { IProps, ISfcDialect } from '../vue-sfc/component.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import {
  INDENT,
  TAG_KIND,
  expressionCode,
  hasRefAttribute,
  renderAttributes,
  spreadsName,
} from '../vue-sfc/template.ts';
import type { ITemplateHost } from '../vue-sfc/template.ts';
import { svelteReactivity } from './reactivity.ts';

const BRIDGE_MODULE = '@symbiote-native/svelte/native-view-bridge';
const HOST_PROPS = 'hostProps';
const DYNAMIC_ELEMENT = 'svelte:element';
const PROPS_RUNE = '$props';
const CHILDREN_PROP = 'children';
const KEY_PROP = 'key';
// A quoted attribute interpolates `{`, so such a string is written as an expression
const NEEDS_EXPRESSION = /[{"]/;
const FORWARD_ATTACHMENTS = 'forwardAttachments';
const ATTACHMENTS_PROP = 'attachments';
const COMPONENT_TAG = /^[A-Z]/;

function childrenEntry(local: string) {
  if (local === CHILDREN_PROP) return shorthandProperty(local);
  return t.objectProperty(t.identifier(CHILDREN_PROP), t.identifier(local));
}

// `children` is a prop here, taken whenever the script or the markup names it
function propsLine(props: IProps, slotName: string | null): string {
  const pattern = stripPatternTypes(t.objectPattern(props.kept));
  const childrenName = slotName ?? props.childrenName;
  if (childrenName !== null) pattern.properties.push(childrenEntry(childrenName));
  if (props.restName !== null) pattern.properties.push(t.restElement(t.identifier(props.restName)));
  if (pattern.properties.length === 0) return '';
  const call = t.callExpression(t.identifier(PROPS_RUNE), []);
  return `${printCode(t.variableDeclaration('let', [t.variableDeclarator(pattern, call)]))}\n`;
}

export const SVELTE_REF_NOTE = 'a caller takes the forwarded ref with `{@attach}`';

const notes = (props: IProps): string[] => [
  'SFC script carries no types',
  ...(props.refName === null ? [] : [SVELTE_REF_NOTE]),
];

// What the component's script has to bring in or take as a prop for the markup written so far
type INeeds = { bridge: Set<string>; attachments: string | null };

// A caller's attachments arrive among the rest props, and run only on the element that takes them
function attachmentForward(host: ITemplateHost, needs: INeeds): string {
  needs.bridge.add(FORWARD_ATTACHMENTS);
  if (host.restName === null) needs.attachments = ATTACHMENTS_PROP;
  return ` {@attach ${FORWARD_ATTACHMENTS}(() => ${host.restName ?? ATTACHMENTS_PROP})}`;
}

// A spread already runs them on a template tag and hands them on to a component
function taggedForward(element: JSXElement, name: string, host: ITemplateHost, needs: INeeds): string {
  if (!hasRefAttribute(element) || spreadsName(element, host.restName)) return '';
  if (COMPONENT_TAG.test(name)) return refuse('a ref forwarded to a component without the rest spread');
  return attachmentForward(host, needs);
}

// A dynamic tag takes a mixed-case native view name, its props through an attachment
function nativeOpening(element: JSXElement, viewName: string, host: ITemplateHost): string {
  const bag = stripExpressionTypes(t.objectExpression(renderProps(element, host.refName)));
  return `${DYNAMIC_ELEMENT} this={'${viewName}'} {@attach ${HOST_PROPS}(${printCode(bag)})}`;
}

export function svelteSfcDialect(): ISfcDialect {
  const needs: INeeds = { bridge: new Set(), attachments: null };
  return {
    extension: '.svelte',
    isTemplateUnwrapping: false,
    scriptTag: '<script lang="ts">',
    reactivity: () => svelteReactivity({ hasRunes: true }),
    // Read after the markup is written, which is what says whether a rest has to be added
    propsLine: (props, slotName) =>
      propsLine({ ...props, restName: props.restName ?? needs.attachments }, slotName),
    notes,
    importLines: () =>
      needs.bridge.size === 0
        ? []
        : [`import { ${[...needs.bridge].sort().join(', ')} } from '${BRIDGE_MODULE}';`],
    slot: (name) => `{@render ${name}?.()}`,
    conditional: (lines, condition, depth) => {
      const pad = INDENT.repeat(depth);
      return [`${pad}{#if ${condition}}`, ...lines.map((line) => `${INDENT}${line}`), `${pad}{/if}`];
    },
    text: (code) => `{${code}}`,
    attribute: (name, value) => {
      if (name === KEY_PROP) return refuse('key outside a list has no Svelte attribute');
      const isPlainString = t.isStringLiteral(value) && !NEEDS_EXPRESSION.test(value.value);
      return isPlainString ? `${name}="${value.value}"` : `${name}={${expressionCode(value)}}`;
    },
    spread: (code) => `{...${code}}`,
    element: (element, tag, host) => {
      if (tag.kind === TAG_KIND.component) {
        const attributes = renderAttributes(element, host);
        const forward = taggedForward(element, tag.name, host, needs);
        return { open: `${tag.name}${attributes}${forward}`, close: tag.name };
      }
      needs.bridge.add(HOST_PROPS);
      const opening = nativeOpening(element, tag.viewName, host);
      // The prop bag writes attributes only, so the attachments need one of their own
      const forward = hasRefAttribute(element) ? attachmentForward(host, needs) : '';
      return { open: `${opening}${forward}`, close: DYNAMIC_ELEMENT };
    },
    // The root sits one level in, where Svelte markup starts at the margin
    wrap: (lines) => `${lines.map((line) => line.slice(INDENT.length)).join('\n')}\n`,
  };
}
