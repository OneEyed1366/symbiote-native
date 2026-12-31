// A hook that hands its deps list on to an effect: the list is a value, not an array literal
import { describe, expect, it } from 'vitest';
import { h, nextTick, ref } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

const optionalDeps = {
  'index.ts': `
    import { useLayoutEffect } from 'react';
    export function useListen(register: () => () => void, deps?: unknown[]) {
      useLayoutEffect(() => register(), deps);
    }`,
};

it.each(TARGETS)('accepts omitted layout effect dependencies in %s', target => {
  const port = portSource(`optional-deps/${target}`, optionalDeps, target);
  expect(statusOf(port, 'useListen')).toBe('ported');
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('reruns only the listener without a dependency list after an update', async () => {
  const port = portSource(
    'optional-deps-live',
    optionalDeps,
    PORT_TARGET.vueSfc,
  );
  const { useListen } = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  installRecordingFabric();
  const label = ref('first');
  const events: string[] = [];
  const register = (name: string) => () => {
    events.push(name);
    return () => events.push(`release ${name}`);
  };
  const root = 91_862;
  try {
    mount(root, {
      setup() {
        useListen(register('live'));
        useListen(register('once'), []);
        return () => h('view', { testID: label.value });
      },
    });
    await nextTick();
    label.value = 'second';
    await nextTick();
    expect(events).toEqual(['live', 'once', 'release live', 'live']);
  } finally {
    unmount(root);
  }
  expect(events.slice(-2).sort()).toEqual(['release live', 'release once']);
});

const RUNS_ON_A_LIST = [
  "import { useEffect, useMemo } from 'react';",
  'export function useRun(run: () => void, dependencies: readonly unknown[]): number {',
  '  const size = useMemo(() => dependencies.length, dependencies);',
  '  useEffect(() => {',
  '    run();',
  '  }, dependencies);',
  '  return size;',
  '}',
].join('\n');

// Called for what it does while the hook runs, which a port that runs it once does at once
const MEMO_FOR_ITS_EFFECT = [
  "import { useMemo, useRef } from 'react';",
  'export function useFlag(): { current: boolean } {',
  '  const flag = useRef(false);',
  '  useMemo(() => {',
  '    flag.current = true;',
  '  }, []);',
  '  return flag;',
  '}',
].join('\n');

describe.each([
  [
    'a hook whose effect and memo take a deps list handed in',
    RUNS_ON_A_LIST,
    'useRun',
  ],
  [
    'a hook that calls useMemo for what it does',
    MEMO_FOR_ITS_EFFECT,
    'useFlag',
  ],
])('%s', (_title, source, hook) => {
  it.each(TARGETS)('is ported to %s', target => {
    const ported = portSource(
      `effect-deps-${hook}-${target}`,
      { 'index.ts': source },
      target,
    );

    expect(statusOf(ported, hook)).toBe('ported');
  });
});
