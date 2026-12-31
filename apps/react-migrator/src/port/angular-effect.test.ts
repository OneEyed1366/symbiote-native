// A React effect in an Angular port keeps React's timing: mount, dep change, cleanup, unmount
import '@angular/compiler';
import { Component } from '@angular/core';
import type { Signal } from '@angular/core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { PORT_TARGET } from './port-package';
import { portSource } from './rules-harness';

const ROOT_TAG = 90_731;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const SOURCE = [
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

type ICounterPort = {
  emit: (next: number) => void;
  listenerCount: () => number;
  runs: string[];
  injectCount: () => Signal<number>;
};

async function mountHook(
  name: string,
): Promise<{ port: ICounterPort; count: Signal<number> }> {
  const ported = portSource(name, { 'index.ts': SOURCE }, PORT_TARGET.angular);
  const port: ICounterPort = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.ts')
  );
  const captured: Signal<number>[] = [];
  class Host {
    constructor() {
      captured.push(port.injectCount());
    }
  }
  mount(
    ROOT_TAG,
    Component({
      selector: 'symbiote-ported-hook',
      standalone: true,
      template: '',
    })(Host),
  );
  await tick();
  return { port, count: captured[0] };
}

afterEach(() => {
  unmount(ROOT_TAG);
  fabric.reset();
});

describe('a custom hook with state and effects, ported to angular', () => {
  it('subscribes after mount and holds each value it is given', async () => {
    const { port, count } = await mountHook('angular-effect-value');

    port.emit(3);

    expect(count()).toBe(3);
  });

  it('reruns an effect only when a dep value changes, after its cleanup', async () => {
    const { port } = await mountHook('angular-effect-deps');

    port.emit(1);
    await tick();
    // The dep `count > 0` stays true here, so nothing runs
    port.emit(2);
    await tick();

    expect(port.runs).toEqual(['run 0', 'cleanup', 'run 1']);
  });

  it('runs every cleanup on unmount', async () => {
    const { port } = await mountHook('angular-effect-unmount');

    unmount(ROOT_TAG);

    expect([port.listenerCount(), port.runs.at(-1)]).toEqual([0, 'cleanup']);
  });
});
