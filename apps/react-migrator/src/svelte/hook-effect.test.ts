// A React hook with state and effects, ported to a Svelte rune module and run in a component
import '../slow-compile.fixture';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from '../port/targets';
import { portSource } from '../port/rules-harness';

const ROOT_TAG = 90_732;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const probeFile = fileURLToPath(
  new URL('./fixtures/hook-probe.svelte', import.meta.url),
);

const COUNTER = [
  "import { useEffect, useState } from 'react';",
  'const listeners = new Set<(next: number) => void>();',
  'export const emit = (next: number): void => listeners.forEach(listener => listener(next));',
  'export const listenerCount = (): number => listeners.size;',
  'export const runs: string[] = [];',
  'export function useCount(): number {',
  '  const [count, setCount] = useState(0);',
  '  useEffect(() => {',
  '    const listener = (next: number) => setCount(next);',
  '    listeners.add(listener);',
  '    return () => {',
  '      listeners.delete(listener);',
  '    };',
  '  }, []);',
  '  useEffect(() => {',
  '    runs.push(`run ${count}`);',
  '    return () => {',
  "      runs.push('cleanup');",
  '    };',
  '  }, [count > 0]);',
  '  return count;',
  '}',
].join('\n');

const FILES = {
  'index.ts':
    "export { emit, listenerCount, runs, useCount } from './counter';",
  'counter.ts': COUNTER,
};

type ICount = { readonly current: number };

type ICounterPort = {
  emit: (next: number) => void;
  listenerCount: () => number;
  runs: string[];
  useCount: () => ICount;
};

// The ledger of a port keeps its modules apart, so each case starts with no listener
async function mountHook(
  name: string,
  files: Record<string, string> = FILES,
): Promise<{ port: ICounterPort; count: ICount; outDir: string }> {
  const { outDir } = portSource(name, files, PORT_TARGET.svelte);
  const port: ICounterPort = await import(
    /* @vite-ignore */ join(outDir, 'index.ts')
  );
  const { default: probe } = await import(/* @vite-ignore */ probeFile);
  const captured: ICount[] = [];
  mount(ROOT_TAG, probe, {
    hook: port.useCount,
    expose: (result: ICount) => void captured.push(result),
  });
  await tick();
  return { port, count: captured[0], outDir };
}

const READOUT = [
  "import { Text } from 'react-native';",
  "import { useCount } from './counter';",
  'export function Readout() {',
  '  const count = useCount();',
  '  return <Text>{typeof count}</Text>;',
  '}',
].join('\n');

const live = createLiveTree(fabric);

afterEach(() => {
  unmount(ROOT_TAG);
  fabric.reset();
});

describe('a package whose entry itself holds state', () => {
  it('reports the name the entry was written to', async () => {
    const report = portSource(
      'svelte-effect-entry',
      { 'index.ts': COUNTER },
      PORT_TARGET.svelte,
    );
    const port: ICounterPort = await import(
      /* @vite-ignore */ join(report.outDir, report.entryOut)
    );

    expect(typeof port.useCount).toBe('function');
  });
});

describe('a component that imports a hook from a module with state', () => {
  it('finds the module under the name its port was written to', async () => {
    const files = {
      'index.ts':
        "export { Readout } from './Readout';\nexport { listenerCount } from './counter';",
      'counter.ts': COUNTER,
      'Readout.tsx': READOUT,
    };
    const { outDir } = portSource(
      'svelte-effect-component',
      files,
      PORT_TARGET.svelte,
    );
    const { default: readout } = await import(
      /* @vite-ignore */ join(outDir, 'Readout.svelte')
    );

    mount(ROOT_TAG, readout, {});
    await tick();

    // What upstream paints under React: the hook returns the count itself
    expect(live.serialize(live.appRoot())).toContain('number');
  });

  it('runs its own effect after mount and the cleanup on unmount', async () => {
    const files = {
      'index.ts':
        "export { Ticker } from './Ticker';\nexport { runs } from './log';",
      'log.ts': 'export const runs: string[] = [];',
      'Ticker.tsx': [
        "import { useEffect } from 'react';",
        "import { Text } from 'react-native';",
        "import { runs } from './log';",
        'export function Ticker() {',
        '  useEffect(() => {',
        "    runs.push('mounted');",
        '    return () => {',
        "      runs.push('cleanup');",
        '    };',
        '  }, []);',
        '  return <Text>tick</Text>;',
        '}',
      ].join('\n'),
    };
    const { outDir } = portSource(
      'svelte-effect-own',
      files,
      PORT_TARGET.svelte,
    );
    const log: { runs: string[] } = await import(
      /* @vite-ignore */ join(outDir, 'log.ts')
    );
    const { default: ticker } = await import(
      /* @vite-ignore */ join(outDir, 'Ticker.svelte')
    );

    mount(ROOT_TAG, ticker, {});
    await tick();
    unmount(ROOT_TAG);
    await tick();

    expect(log.runs).toEqual(['mounted', 'cleanup']);
  });

  // `Counter.svelte` is the component, so the module beside it needs a name of its own
  it('keeps a hook reachable when a component in the same file is named like the file', async () => {
    const files = {
      'index.ts': "export { Counter, useTotal } from './Counter';",
      'Counter.tsx': [
        "import { useState } from 'react';",
        "import { Text } from 'react-native';",
        'export function useTotal(): number {',
        '  const [total] = useState(0);',
        '  return total;',
        '}',
        'export function Counter() {',
        '  const total = useTotal();',
        '  return <Text>{typeof total}</Text>;',
        '}',
      ].join('\n'),
    };
    const { outDir } = portSource(
      'svelte-effect-namesake',
      files,
      PORT_TARGET.svelte,
    );
    const port: Record<string, unknown> = await import(
      /* @vite-ignore */ join(outDir, 'index.ts')
    );
    const { default: counter } = await import(
      /* @vite-ignore */ join(outDir, 'Counter.svelte')
    );

    mount(ROOT_TAG, counter, {});
    await tick();

    expect(typeof port.useTotal).toBe('function');
    expect(live.serialize(live.appRoot())).toContain('number');
  });
});

describe('the types of a port with state', () => {
  it('check clean, the runes and the rune module specifier included', () => {
    const { outDir } = portSource(
      'svelte-effect-types',
      FILES,
      PORT_TARGET.svelte,
    );

    expect(typecheckPort(outDir, PORT_TARGET.svelte)).toEqual([]);
  });
});

describe('a custom hook with state and effects, ported to svelte', () => {
  it('subscribes after mount and holds each value it is given', async () => {
    const { port, count } = await mountHook('svelte-effect-value');

    port.emit(3);

    expect(count.current).toBe(3);
  });

  it('reruns an effect only when a dep value changes, after its cleanup', async () => {
    const { port } = await mountHook('svelte-effect-deps');

    port.emit(1);
    await tick();
    // The dep `count > 0` stays true here, so nothing runs
    port.emit(2);
    await tick();

    expect(port.runs).toEqual(['run 0', 'cleanup', 'run 1']);
  });

  // `.then(setX)` is how upstream hooks take their first reading
  it('hands the setter itself on, for a value and then an updater', async () => {
    const passed = COUNTER.replace(
      '    listeners.add(listener);',
      [
        '    listeners.add(listener);',
        '    Promise.resolve(5).then(setCount);',
        '    Promise.resolve((previous: number) => previous + 2).then(setCount);',
      ].join('\n'),
    );
    const files = { ...FILES, 'counter.ts': passed };

    const { count, outDir } = await mountHook('svelte-setter-value', files);

    expect(count.current).toBe(7);
    expect(typecheckPort(outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('runs every cleanup on unmount', async () => {
    const { port } = await mountHook('svelte-effect-unmount');

    unmount(ROOT_TAG);
    await tick();

    expect([port.listenerCount(), port.runs.at(-1)]).toEqual([0, 'cleanup']);
  });
});
