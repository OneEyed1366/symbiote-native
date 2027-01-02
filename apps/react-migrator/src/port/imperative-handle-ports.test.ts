// `useImperativeHandle` over the forwarded ref hands the caller the same methods on each target
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
} from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const HEAD = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export type IBoxHandle = { ping: () => void; getCount: () => number };',
  'export const Box = React.forwardRef<IBoxHandle>((_props, ref) => {',
  '  const [count] = React.useState(1);',
  '  const boxRef = React.useRef<View>(null);',
];
const TAIL = ['  return <View ref={boxRef} />;', '});'];

// `getCount` reads state: a read the port leaves unrewritten fails tsc against `() => number`
const CLOSURES = [
  ...HEAD,
  '  React.useImperativeHandle(',
  '    ref,',
  '    () => ({',
  '      ping: () => boxRef.current?.measure(() => {}),',
  '      getCount: () => count,',
  '    }),',
  '    [count],',
  '  );',
  ...TAIL,
];

// The factory reads a value while it builds, so each method has to read it when called
const EAGER = [
  ...HEAD,
  '  React.useImperativeHandle(ref, () => {',
  '    const first = count;',
  '    return { ping: () => {}, getCount: () => first };',
  '  });',
  ...TAIL,
];

// A step that does something would run at every call, or never
const ACTING = [
  ...HEAD,
  '  React.useImperativeHandle(ref, () => {',
  "    console.warn('built');",
  '    return { ping: () => {}, getCount: () => count };',
  '  });',
  ...TAIL,
];

const LIVE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export type IBoxHandle = { read: () => string };',
  'export const Box = React.forwardRef<IBoxHandle, { label: string }>(({ label }, ref) => {',
  '  React.useImperativeHandle(ref, () => {',
  '    const loud = label.toUpperCase();',
  '    return { read: () => loud };',
  '  });',
  '  return <View />;',
  '});',
].join('\n');

// The methods are declared above and only named by the factory
const NAMED = [
  ...HEAD,
  '  const ping = () => boxRef.current?.measure(() => {});',
  '  const getCount = React.useCallback(() => count, [count]);',
  '  React.useImperativeHandle(ref, () => ({ ping, getCount }));',
  ...TAIL,
];

// A name bound to a value would be handed out once and never again
const NAMED_VALUE = [
  ...HEAD,
  '  const total = count;',
  '  React.useImperativeHandle(ref, () => ({ total }));',
  ...TAIL,
];

const CASES = [
  { target: PORT_TARGET.vueSfc, file: 'Box.vue', handsOut: 'defineExpose(' },
  { target: PORT_TARGET.vueTsx, file: 'index.tsx', handsOut: 'expose(' },
  { target: PORT_TARGET.solid, file: 'index.tsx', handsOut: 'ref?.(' },
  {
    target: PORT_TARGET.svelte,
    file: 'Box.svelte',
    handsOut: 'export const ping',
  },
];

describe.each(CASES)(
  'an imperative handle in a $target port',
  ({ target, file, handsOut }) => {
    it('hands the caller the methods and passes tsc', () => {
      const files = { 'index.tsx': CLOSURES.join('\n') };
      const ported = portSource(`handle-closures-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(readFileSync(join(ported.outDir, file), 'utf8')).toContain(
        handsOut,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('takes the methods by the names of local functions', () => {
      const files = { 'index.tsx': NAMED.join('\n') };
      const ported = portSource(`handle-named-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('refuses a name that holds a value', () => {
      const files = { 'index.tsx': NAMED_VALUE.join('\n') };
      const ported = portSource(`handle-value-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toContain('useImperativeHandle');
    });

    it('ports a factory that computes before it returns, and passes tsc', () => {
      const files = { 'index.tsx': EAGER.join('\n') };
      const ported = portSource(`handle-eager-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('refuses a factory that does something before it returns', () => {
      const files = { 'index.tsx': ACTING.join('\n') };
      const ported = portSource(`handle-acting-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toContain('useImperativeHandle');
    });

    it('ports a getter member in useImperativeHandle and passes tsc', () => {
      const source = [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        'export type IBoxHandle = { ping: () => void; readonly count: number };',
        'export const Box = React.forwardRef<IBoxHandle>((_props, ref) => {',
        '  const [count] = React.useState(1);',
        '  React.useImperativeHandle(ref, () => ({',
        '    ping: () => {},',
        '    get count(): number {',
        '      return count;',
        '    },',
        '  }));',
        '  return <View />;',
        '});',
      ].join('\n');
      const ported = portSource(
        `handle-getter-${target}`,
        { 'index.tsx': source },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

type IBoxHandle = { read: () => string };

const ROOT_TAG = 90_700;
const run = portSource(
  'handle-live-run',
  { 'index.tsx': LIVE },
  PORT_TARGET.vueSfc,
);
const port: { Box: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
installRecordingFabric();

describe('a handle whose factory computes, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('reads the value of the current props', async () => {
    const handle = shallowRef<IBoxHandle | null>(null);
    const label = ref('a');
    const render = () => h(port.Box, { ref: handle, label: label.value });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(handle.value?.read()).toBe('A');

    label.value = 'b';
    await nextTick();

    expect(handle.value?.read()).toBe('B');
  });
});
