import { join } from 'node:path';
import { defineComponent, nextTick } from '@vue/runtime-core';
import { describe, expect, it, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = `
import { useEffect, useRef } from 'react';
export const owners = new Map<number, number>();
let next = 0;
export function useClaim(tags: number[]) {
  if (!__DEV__) { return; }
  const owner = useRef(-1);
  if (owner.current === -1) owner.current = next++;
  useEffect(() => {
    const id = owner.current;
    for (const tag of tags) owners.set(tag, id);
    return () => {
      for (const tag of tags) if (owners.get(tag) === id) owners.delete(tag);
    };
  }, [tags]);
}`;

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe('a setup hook behind a build flag', () => {
  it.each(TARGETS)('ports the guarded effect to %s', target => {
    const port = portSource(
      `setup-guard-${target}`,
      { 'index.ts': SOURCE },
      target,
    );
    expect(statusOf(port, 'useClaim')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });

  it.each(['if (!tags.length) return;', 'if (!__DEV__) return 1;'])(
    'refuses %s',
    guard => {
      const source = SOURCE.replace('if (!__DEV__) { return; }', guard);
      const port = portSource('setup-guard-negative', { 'index.ts': source });
      expect(statusOf(port, 'useClaim')).toContain('early return');
    },
  );

  it.each([true, false])(
    'tracks ownership through cleanup with dev mode %s',
    async isDev => {
      const port = portSource(`setup-guard-run-${isDev}`, {
        'index.ts': `${SOURCE}
          import { useState } from 'react';
          export function useDetector() {
            const [tags, setTags] = useState([1, 2]);
            useClaim(tags);
            return setTags;
          }`,
      });
      expect(statusOf(port, 'useClaim')).toBe('ported');
      const guard: {
        owners: Map<number, number>;
        useDetector(): { value: (tags: number[]) => void };
      } = await import(/* @vite-ignore */ join(port.outDir, 'index.ts'));
      let update: ((tags: number[]) => void) | undefined;
      installRecordingFabric();
      vi.stubGlobal('__DEV__', isDev);
      const root = 90_783;
      try {
        mount(
          root,
          defineComponent({
            setup() {
              update = guard.useDetector().value;
              return () => null;
            },
          }),
        );
        await nextTick();
        expect([...guard.owners]).toEqual(
          isDev
            ? [
                [1, 0],
                [2, 0],
              ]
            : [],
        );
        expect(update).toBeTypeOf('function');
        update?.([3]);
        await nextTick();
        expect([...guard.owners]).toEqual(isDev ? [[3, 0]] : []);
      } finally {
        unmount(root);
        vi.unstubAllGlobals();
      }
      expect(guard.owners.size).toBe(0);
    },
  );
});
