// A `ReactNode` prop drawn in the markup shows the element the caller passed, not its text
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = [
  "import type { ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'export function Frame({ fallback, flag }: { fallback?: ReactNode; flag: boolean }) {',
  '  return <View>{flag ? fallback : null}</View>;',
  '}',
].join('\n');

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx, PORT_TARGET.svelte])(
  'a node prop in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `node-prop-${target}`,
        { 'index.tsx': SOURCE },
        target,
      );

      expect(statusOf(ported, 'Frame')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const REPLACED_CHILDREN = [
  "import type { ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'export function Frame({ pages, ...props }: { pages: ReactNode; children?: ReactNode }) {',
  '  return <View {...props} children={pages} />;',
  '}',
].join('\n');

const EARLY = [
  "import type { ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'export function Guarded({ fallback, isFailed }: { fallback?: ReactNode; isFailed: boolean }) {',
  '  if (isFailed) {',
  '    return fallback ?? null;',
  '  }',
  '  return <View />;',
  '}',
].join('\n');

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
])('a node returned early in a %s port', target => {
  it('is ported and passes tsc', () => {
    const ported = portSource(
      `node-early-${target}`,
      { 'index.tsx': EARLY },
      target,
    );

    expect(statusOf(ported, 'Guarded')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const run = portSource(
  'node-prop-run',
  { 'index.tsx': SOURCE },
  PORT_TARGET.vueSfc,
);
const early = portSource(
  'node-early-run',
  { 'index.tsx': EARLY },
  PORT_TARGET.vueSfc,
);
const guarded: { Guarded: Component } = await import(
  /* @vite-ignore */ `${early.outDir}/index.ts`
);
const port: { Frame: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const ROOT_TAG = 90_775;

beforeEach(() => fabric.reset());

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'draws explicit children after a prop spread in %s',
  async target => {
    const ported = portSource(
      `explicit-children/${target}`,
      { 'index.tsx': REPLACED_CHILDREN },
      target,
    );
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const { Frame }: { Frame: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/${entry}`
    );
    const render = () =>
      h(
        Frame,
        {
          pages: [
            h('text', null, 'visible page'),
            h('text', null, 'placeholder'),
          ],
        },
        { default: () => h('text', null, 'original page') },
      );
    mount(ROOT_TAG, defineComponent({ render }));
    try {
      await nextTick();
      const output = live.serialize(live.appRoot());
      expect(output).toContain('visible page');
      expect(output).toContain('placeholder');
      expect(output).not.toContain('original page');
    } finally {
      unmount(ROOT_TAG);
    }
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  },
);

describe('a node prop at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws the element the caller passed once the flag holds', async () => {
    const flag = ref(false);
    const passed = (): VNode[] => [
      h('text', null, 'passed words'),
      h('text', null, 'second child'),
    ];
    mount(
      ROOT_TAG,
      defineComponent({
        render: () => h(port.Frame, { fallback: passed(), flag: flag.value }),
      }),
    );
    await nextTick();

    expect(live.serialize(live.appRoot())).not.toContain('passed words');

    flag.value = true;
    await nextTick();

    const output = live.serialize(live.appRoot());
    expect(output).toContain('passed words');
    expect(output).toContain('second child');
  });

  it('returns the element in place of the rest while the load has failed', async () => {
    const isFailed = ref(false);
    const render = () =>
      h(guarded.Guarded, {
        fallback: h('view', { testID: 'fallback' }),
        isFailed: isFailed.value,
      });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();
    const has = (testID: string): boolean =>
      fabric.find(node => node.props.testID === testID) !== undefined;

    expect(has('fallback')).toBe(false);

    isFailed.value = true;
    await nextTick();

    expect(has('fallback')).toBe(true);
  });
});
