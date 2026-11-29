// How a Vue SFC spells a component: its `<template>`, `defineProps` and `vue` imports
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { isFunctionValue } from '../react-shapes.ts';
import { VUE_REF_NOTE, refuseRefBelowRoot, stripPatternTypes } from './component.ts';
import type { IProps, ISfcDialect } from './component.ts';
import { VUE_TYPE_APIS, vueReactivity } from './hooks.ts';
import { INDENT, TAG_KIND, expressionCode, kebab, renderAttributes } from './template.ts';

const SFC_VUE_MODULE = 'vue';
const DEFINE_PROPS = 'defineProps';
const EVENT_PROP = /^on[A-Z]/;
const KEY_PROP = 'key';

const quoted = (code: string): string => code.replaceAll('"', '&quot;');

function propsLine(props: IProps): string {
  if (props.names.length === 0) return '';
  const call = `${DEFINE_PROPS}(${JSON.stringify(props.names)})`;
  return `const ${printCode(stripPatternTypes(t.objectPattern(props.kept)))} = ${call};\n`;
}

function notes(props: IProps): string[] {
  const dropped = ['SFC script carries no types'];
  if (props.refName !== null) dropped.push(VUE_REF_NOTE);
  if (props.restName !== null) dropped.push('rest props reach the root through attribute fallthrough');
  return dropped;
}

function conditional(lines: string[], condition: string, depth: number): string[] {
  const [only] = lines;
  if (lines.length === 1 && only !== undefined) {
    return [only.replace(/^(\s*<[\w-]+)/, `$1 v-if="${quoted(condition)}"`)];
  }
  const pad = INDENT.repeat(depth);
  return [`${pad}<template v-if="${quoted(condition)}">`, ...lines, `${pad}</template>`];
}

export const vueSfcDialect = (): ISfcDialect => ({
  extension: '.vue',
  isTemplateUnwrapping: true,
  scriptTag: '<script setup lang="ts">',
  reactivity: vueReactivity,
  propsLine,
  notes,
  checkRef: refuseRefBelowRoot,
  importLines: (apis) => frameworkImportLines(apis, VUE_TYPE_APIS, SFC_VUE_MODULE),
  slot: () => '<slot />',
  conditional,
  text: (code) => `{{ ${code} }}`,
  attribute: (name, value, host) => {
    if (t.isStringLiteral(value) && name !== KEY_PROP) return `${name}="${quoted(value.value)}"`;
    if (EVENT_PROP.test(name)) {
      const handler = isFunctionValue(value) ? host.hoist(name, value) : expressionCode(value);
      return `@${kebab(name.slice(2)).slice(1)}="${quoted(handler)}"`;
    }
    return `:${name}="${quoted(expressionCode(value))}"`;
  },
  // The rest of the props reaches the root through Vue's attribute fallthrough
  spread: (code, isRest) => (isRest ? null : `v-bind="${quoted(code)}"`),
  element: (element, tag, host) => {
    const isNative = tag.kind === TAG_KIND.native;
    const name = isNative ? `component is="${tag.viewName}"` : tag.name;
    return { open: `${name}${renderAttributes(element, host)}`, close: isNative ? 'component' : tag.name };
  },
  wrap: (lines) => ['<template>', ...lines, '</template>', ''].join('\n'),
});
