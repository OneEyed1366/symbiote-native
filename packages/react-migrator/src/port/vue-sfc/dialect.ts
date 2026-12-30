// How a Vue SFC spells a component: its `<template>`, `defineProps` and `vue` imports
import { parseExpression } from '@babel/parser';
import type { ObjectPattern, TSType, TSTypeElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { frameworkImportLines } from '../module-imports.ts';
import { isFunctionValue } from '../react-shapes.ts';
import { typeHandlers } from '../vue-tsx/component.ts';
import { VUE_REF_NOTE, carriedType, stripPatternTypes } from './component.ts';
import type { IProps, IPropsTyping, ISfcDialect } from './component.ts';
import { PORT_RUNTIME, VUE_API, VUE_TYPE_APIS } from './hooks.ts';
import { restPropMembers } from './indexed-props.ts';
import { vueReactivity } from './reactivity.ts';
import { writtenMembers } from './sfc-imports.ts';
import {
  INDENT,
  KEY_PROP,
  TAG_KIND,
  expressionCode,
  kebab,
  renderAttributes,
} from './template.ts';

const SFC_VUE_MODULE = 'vue';
const DEFINE_PROPS = 'defineProps';
const DEFINE_EXPOSE = 'defineExpose';
const EVENT_PROP = /^on[A-Z]/;
const NEVER_BOOLEAN: ReadonlySet<TSType['type']> = new Set<TSType['type']>([
  'TSStringKeyword',
  'TSNumberKeyword',
  'TSFunctionType',
  'TSArrayType',
  'TSTypeLiteral',
]);

const quotedText = (text: string): string =>
  `"${text.replaceAll('"', '&quot;')}"`;

// `vue-tsc` reads `&quot;` as code, so the strings of an expression take single quotes
function quotedCode(code: string): string {
  const expression = parseExpression(code, { plugins: ['typescript'] });
  // A literal prints as the source wrote it for as long as it keeps that text
  t.traverseFast(expression, node => {
    if (t.isStringLiteral(node)) delete node.extra;
  });
  return quotedText(
    printCode(expression, { jsescOption: { quotes: 'single', minimal: true } }),
  );
}

// Vue gives an absent boolean `false` where React leaves `undefined`, a written default stops that
function keepAbsent(pattern: ObjectPattern, members: TSTypeElement[]): void {
  const optional = members.flatMap(member => {
    if (!t.isTSPropertySignature(member) || !member.optional) return [];
    const type = member.typeAnnotation?.typeAnnotation.type;
    return t.isIdentifier(member.key) && !(type && NEVER_BOOLEAN.has(type))
      ? [member.key.name]
      : [];
  });
  for (const entry of pattern.properties) {
    if (!t.isObjectProperty(entry) || !t.isIdentifier(entry.key)) continue;
    if (!optional.includes(entry.key.name) || !t.isIdentifier(entry.value))
      continue;
    entry.value = t.assignmentPattern(entry.value, t.identifier('undefined'));
  }
}

function propsLine(
  props: IProps,
  _slotName: string | null,
  typing: IPropsTyping,
): string {
  if (props.names.length === 0) return '';
  const pattern = stripPatternTypes(t.objectPattern(props.kept));
  // A declared member stops falling through, which would take it away from `...rest`
  const selected = restPropMembers(props, typing);
  const members =
    selected ??
    (props.restName === null
      ? writtenMembers(typing.declared, typing.program)
      : null);
  const annotation = selected
    ? t.tsTypeAnnotation(t.tsTypeLiteral(selected))
    : typing.declared;
  const isUnion =
    annotation !== null && t.isTSUnionType(annotation.typeAnnotation);
  const canCarry =
    members !== null ||
    (props.restName === null && annotation !== null && !isUnion);
  const type = canCarry
    ? carriedType({ ...typing, declared: annotation })
    : null;
  if (members && type) keepAbsent(pattern, members);
  let declared: string;
  if (type) {
    declared = `<${printCode(type)}>()`;
  } else if (typing.isGeneric) {
    const fields = props.names.map(name => `${name}?: unknown`).join('; ');
    declared = `<{ ${fields} }>()`;
  } else {
    declared = `(${JSON.stringify(props.names)})`;
  }
  // Nothing read, so nothing is bound: the line only declares them
  const bound =
    pattern.properties.length === 0 ? '' : `const ${printCode(pattern)} = `;
  return `${bound}${DEFINE_PROPS}${declared};\n`;
}

function notes(props: IProps): string[] {
  const dropped: string[] = [];
  if (props.refName !== null) dropped.push(VUE_REF_NOTE);
  if (props.restName !== null)
    dropped.push('rest props reach their element as attributes');
  return dropped;
}

const OPENING_TAG = /^(\s*<[\w-]+)/;

function conditional(
  lines: string[],
  condition: string,
  depth: number,
): string[] {
  const [only] = lines;
  // A text line has no tag to carry the directive, so it stands in a `<template>` of its own
  if (lines.length === 1 && only !== undefined && OPENING_TAG.test(only)) {
    return [only.replace(OPENING_TAG, `$1 v-if=${quotedCode(condition)}`)];
  }
  const pad = INDENT.repeat(depth);
  return [
    `${pad}<template v-if=${quotedCode(condition)}>`,
    ...lines,
    `${pad}</template>`,
  ];
}

export const vueSfcDialect = (): ISfcDialect => {
  let apis: Set<import('./hooks.ts').IVueApi> | null = null;
  return {
    extension: '.vue',
    isTemplateUnwrapping: true,
    isTyped: true,
    scriptTag: '<script setup lang="ts">',
    moduleScriptTag: '<script lang="ts">',
    reactivity: nextApis => {
      apis = nextApis;
      return vueReactivity(nextApis);
    },
    propsLine,
    notes,
    isRefRootOnly: true,
    isChildrenSlot: true,
    handOut: handle => [
      t.expressionStatement(
        t.callExpression(t.identifier(DEFINE_EXPOSE), [
          t.identifier(handle.name),
        ]),
      ),
    ],
    importLines: (usedApis, typeNames) => {
      const used = new Set(
        [...usedApis].filter(
          name => !VUE_TYPE_APIS.has(name) || typeNames.has(name),
        ),
      );
      return frameworkImportLines(used, VUE_TYPE_APIS, SFC_VUE_MODULE);
    },
    slot: () => '<slot />',
    nodeTypes: [VUE_API.vnode, VUE_API.vnodeChild],
    rendersExplicitChildren: () => true,
    node: (code, host) => {
      host.runtime.add(PORT_RUNTIME.drawNode);
      return [`<${PORT_RUNTIME.drawNode} :value=${quotedCode(code)} />`];
    },
    conditional,
    each: ({ lines, item, list, key, host, depth }) => {
      apis?.add(VUE_API.computed);
      const listName = host.hoist(
        host.body.scope.generateUid('items'),
        t.callExpression(t.identifier(VUE_API.computed), [
          t.arrowFunctionExpression([], list),
        ]),
      );
      const keyAttr =
        key === null ? '' : ` :key=${quotedCode(expressionCode(key))}`;
      const directive = ` v-for="${item} in ${listName}"${keyAttr}`;
      const [only] = lines;
      if (lines.length === 1 && only !== undefined && OPENING_TAG.test(only)) {
        return [only.replace(OPENING_TAG, `$1${directive}`)];
      }
      const pad = INDENT.repeat(depth);
      return [`${pad}<template${directive}>`, ...lines, `${pad}</template>`];
    },
    text: code => `{{ ${code} }}`,
    attribute: (name, value, host) => {
      if (t.isStringLiteral(value) && name !== KEY_PROP)
        return `${name}=${quotedText(value.value)}`;
      // `@event="flag ? a : b"` returns the handler without calling it
      if (
        EVENT_PROP.test(name) &&
        (t.isIdentifier(value) || isFunctionValue(value))
      ) {
        const handler =
          isFunctionValue(value) && host.loopItem === undefined
            ? host.hoist(name, value)
            : expressionCode(value);
        return `@${kebab(name.slice(2)).slice(1)}=${quotedCode(handler)}`;
      }
      return `:${name}=${quotedCode(expressionCode(value))}`;
    },
    // On a native tag a Vue function ref gets a loose node, which the copied guard narrows
    hostRef: (name, host) => {
      host.runtime.add(PORT_RUNTIME.hostInstance);
      const stored = `${PORT_RUNTIME.hostInstance}(node) ?? null`;
      return `:ref="(node: unknown) => { ${name}.current = ${stored}; }"`;
    },
    // The rest of the props reaches the root through Vue's attribute fallthrough
    spread: (code, isRest) => (isRest ? null : `v-bind=${quotedCode(code)}`),
    restAttrs: '$attrs',
    element: (element, tag, host) => {
      const isNative = tag.kind === TAG_KIND.native;
      // A handler on a native view gets no type from the tag, so the spec's is written on it
      if (isNative && tag.propsType) typeHandlers(element, tag.propsType);
      const name = isNative
        ? `component :is="${host.hoist(
            host.body.scope.generateUid('nativeView'),
            t.stringLiteral(tag.viewName),
          )}"`
        : tag.name;
      return {
        open: `${name}${renderAttributes(element, host)}`,
        close: isNative ? 'component' : tag.name,
      };
    },
    wrap: lines =>
      lines.length === 0
        ? ''
        : ['<template>', ...lines, '</template>', ''].join('\n'),
  };
};
