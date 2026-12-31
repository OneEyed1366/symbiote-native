// `useRef(exprReadingProp).current` keeps one stable instance from setup, not a recomputed memo
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const EFFECTS = [
  "import React, { useEffect, useRef } from 'react';",
  "import { View } from 'react-native';",
  '',
  'export type StackEntry = { translucent: boolean };',
  'export const seenEntries: StackEntry[] = [];',
  'export const removedEntries: StackEntry[] = [];',
  'export const appliedValues: boolean[] = [];',
  '',
  'export function Effects({ translucent }: { translucent?: boolean }) {',
  '  const stackEntry = useRef<StackEntry>({',
  '    translucent: Boolean(translucent),',
  '  }).current;',
  '',
  '  useEffect(() => {',
  '    seenEntries.push(stackEntry);',
  '    return () => {',
  '      removedEntries.push(stackEntry);',
  '    };',
  '  }, [stackEntry]);',
  '',
  '  useEffect(() => {',
  '    stackEntry.translucent = Boolean(translucent);',
  '    appliedValues.push(stackEntry.translucent);',
  '  }, [stackEntry, translucent]);',
  '',
  '  return <View testID={String(Boolean(translucent))} />;',
  '}',
].join('\n');

const NAMESPACED = [
  "import React from 'react';",
  "import { View } from 'react-native';",
  'export function Box({ flag }: { flag?: boolean }) {',
  '  const entry = React.useRef<{ flag: boolean }>({ flag: Boolean(flag) }).current;',
  '  return <View testID={String(entry.flag)} />;',
  '}',
].join('\n');

const FROM_STATE = [
  "import { useRef, useState } from 'react';",
  "import { View } from 'react-native';",
  'export function Box() {',
  '  const [count, setCount] = useState(0);',
  '  const entry = useRef<{ count: number }>({ count }).current;',
  '  return <View testID={String(entry.count)} onLayout={() => setCount(1)} />;',
  '}',
].join('\n');

const PORTING_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.react,
] as const;

describe.each(PORTING_TARGETS)(
  'stable ref initialized from a reactive value, in a %s port',
  target => {
    it('ports and typechecks when initialized from a prop', () => {
      const ported = portSource(
        `stable-ref-init-prop-${target}`,
        { 'index.tsx': EFFECTS },
        target,
      );

      expect(statusOf(ported, 'Effects')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports and typechecks with namespaced React.useRef(...).current', () => {
      const ported = portSource(
        `stable-ref-init-ns-${target}`,
        { 'index.tsx': NAMESPACED },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports and typechecks when initialized from state', () => {
      const ported = portSource(
        `stable-ref-init-state-${target}`,
        { 'index.tsx': FROM_STATE },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

describe('stable ref initialized from a reactive value, in an angular port', () => {
  it('does not wrap useRef(...).current in useMemo (past the stray-hook refusal)', () => {
    const ported = portSource(
      'stable-ref-init-prop-angular',
      { 'index.tsx': EFFECTS },
      PORT_TARGET.angular,
    );

    expect(statusOf(ported, 'Effects')).not.toBe(
      'useRef outside a top-level declaration',
    );
  });
});

const ROOT_TAG = 90_690;
const host = installRecordingFabric();

describe('stable ref initialized from a prop at runtime', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
  });

  it('creates one stable object during setup and mutates it in place when the prop changes', async () => {
    const ported = portSource(
      'stable-ref-init-runtime',
      { 'index.tsx': EFFECTS },
      PORT_TARGET.vueSfc,
    );
    expect(statusOf(ported, 'Effects')).toBe('ported');

    const mod: {
      Effects: Component;
      seenEntries: { translucent: boolean }[];
      removedEntries: { translucent: boolean }[];
      appliedValues: boolean[];
    } = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));

    mod.seenEntries.length = 0;
    mod.removedEntries.length = 0;
    mod.appliedValues.length = 0;

    const translucent = ref(false);
    const Host = defineComponent({
      render: () => h(mod.Effects, { translucent: translucent.value }),
    });

    mount(ROOT_TAG, Host);
    await nextTick();

    expect(mod.seenEntries).toHaveLength(1);
    const [entry] = mod.seenEntries;
    expect(entry?.translucent).toBe(false);
    expect(mod.appliedValues).toEqual([false]);
    expect(mod.removedEntries).toEqual([]);

    translucent.value = true;
    await nextTick();

    // Same single object instance: mount effect did not re-run, update effect mutated it in place
    expect(mod.seenEntries).toHaveLength(1);
    expect(mod.seenEntries[0]).toBe(entry);
    expect(entry?.translucent).toBe(true);
    expect(mod.appliedValues).toEqual([false, true]);
    expect(mod.removedEntries).toEqual([]);
    expect(host.find(node => node.props.testID === 'true')).toBeDefined();

    unmount(ROOT_TAG);
    await nextTick();

    expect(mod.removedEntries).toHaveLength(1);
    expect(mod.removedEntries[0]).toBe(entry);
  });
});
