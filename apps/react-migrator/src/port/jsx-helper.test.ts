// As `defaultRenderLoading` of the WebView: a plain function that hands out elements
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { VNode } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const HELPERS = [
  "import { Text, View } from 'react-native';",
  'export const renderBadge = (label: string) => (',
  '  <View testID="badge">',
  '    <Text testID="badge-text">{label}</Text>',
  '  </View>',
  ');',
  'export function renderChild(child: string | number) {',
  '  if (typeof child === \'string\') return <Text testID="worded">{child}</Text>;',
  '  return child;',
  '}',
  // A callback that draws is no component: it is handed to a call
  'export const renderRows = (labels: string[]) =>',
  '  labels.map((label) => <Text key={label}>{label}</Text>);',
].join('\n');

// As `TSpan` of `extractText`: a component handed in later, typed by React
const SLOT = [
  "import * as React from 'react';",
  "import type { ComponentType } from 'react';",
  // As `xml.tsx`, which imports React's `Component` beside the type
  "import { Component } from 'react';",
  'let Slot: ComponentType<React.PropsWithChildren>;',
  'export function setSlot(next: ComponentType<React.PropsWithChildren>) {',
  '  Slot = next;',
  '}',
  'export const renderSlot = (label: string) => <Slot>{label}</Slot>;',
].join('\n');

const SOURCE = {
  'index.ts': [
    "export { renderBadge, renderChild, renderRows } from './helpers';",
    "export { renderSlot, setSlot } from './slot';",
  ].join('\n'),
  'helpers.tsx': HELPERS,
  'slot.tsx': SLOT,
};

const TARGETS = [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx, PORT_TARGET.svelte];

describe.each(TARGETS)('a render helper in a %s port', target => {
  it('is ported and passes tsc', () => {
    const ported = portSource(`jsx-helper-${target}`, SOURCE, target);

    expect(statusOf(ported, 'renderBadge')).toBe('ported');
    expect(statusOf(ported, 'renderChild')).toBe('ported');
    expect(statusOf(ported, 'renderRows')).toBe('ported');
    expect(statusOf(ported, 'setSlot')).toBe('ported');
    expect(statusOf(ported, 'renderSlot')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const run = portSource('jsx-helper-run', SOURCE, PORT_TARGET.vueSfc);
const port: {
  renderBadge: (label: string) => VNode;
  renderChild: (child: string | number) => VNode | number;
} = await import(/* @vite-ignore */ `${run.outDir}/index.ts`);
const fabric = installRecordingFabric();
const ROOT_TAG = 90_773;
const viewOf = (testID: string) =>
  fabric.find(node => node.props.testID === testID);

describe('a render helper at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws what it hands out, nested elements and all', async () => {
    const render = () =>
      h('view', null, [port.renderBadge('new'), port.renderChild('word')]);
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    const text = viewOf('badge-text');
    expect(text && fabric.parentOf(text.handle)).toBe(viewOf('badge')?.handle);
    expect(viewOf('worded')).toBeDefined();
  });

  it('keeps a return that is no element as it was', () => {
    expect(port.renderChild(7)).toBe(7);
  });
});
