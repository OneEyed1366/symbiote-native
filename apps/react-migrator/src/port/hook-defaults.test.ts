import { computed, ref } from '@vue/runtime-core';
import { describe, expect, it, vi } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

vi.mock('@symbiote-native/reanimated/vue', () => ({
  useSharedValue: vi.fn((initial: number) => ({ value: initial })),
}));

const SOURCE = `
const EMPTY: number | null = 42;
export function useSize(size: number | null = EMPTY): number | null {
  return size;
}
function useInput(): number | null | undefined {
  return undefined;
}
export function useLive(): number | null {
  const size = useInput();
  return useSize(size);
}
export function useMissing(): number | null {
  return useSize();
}`;

const targets = Object.values(PORT_TARGET).filter(
  target => target !== PORT_TARGET.react,
);

const copyDeps = `
  import { useState } from 'react';
  export function useCopy(deps?: readonly number[]) {
    return deps ? [...deps] : deps;
  }
  export function useOwner() {
    const [deps] = useState<number[]>([]);
    return useCopy(deps);
  }`;

it.each(targets)(
  'narrows a reactive dependency list before copying it in %s',
  target => {
    const port = portSource(
      `copy-deps/${target}`,
      { 'index.ts': copyDeps },
      target,
    );
    expect(statusOf(port, 'useCopy')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('reads the dependency list once per copy and preserves missing values', async () => {
  const port = portSource(
    'copy-deps-live',
    { 'index.ts': copyDeps },
    PORT_TARGET.vueSfc,
  );
  const { useCopy } = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const deps = ref<number[] | undefined>([3]);
  const read = vi.fn(() => deps.value);
  const copy = useCopy({
    get value() {
      return read();
    },
  });
  expect(copy.value).toEqual([3]);
  expect(copy.value).not.toBe(deps.value);
  expect(read).toHaveBeenCalledTimes(1);
  deps.value = undefined;
  expect(copy.value).toBeUndefined();
  expect(read).toHaveBeenCalledTimes(2);
  expect(useCopy().value).toBeUndefined();
});

describe('a reactive hook parameter with a default', () => {
  it.each(targets)('accepts omitted and changing arguments in %s', target => {
    const port = portSource(
      `hook-defaults/${target}`,
      { 'index.ts': SOURCE },
      target,
    );
    expect(statusOf(port, 'useSize')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });

  it('refuses a default that would capture another parameter as a holder', () => {
    const port = portSource('hook-defaults/dependent', {
      'index.ts': `
        function useSize(base: number, size: number = base): number { return size; }
        function useInput(): number { return 1; }
        export function useLive(): number {
          const size = useInput();
          return useSize(size, size);
        }`,
    });
    expect(statusOf(port, 'useSize')).toBe(
      'reactive default needs a constant or literal',
    );
  });

  it('initializes one shared value from an inferred numeric default', async () => {
    const port = portSource('hook-defaults/shared', {
      'index.ts': `
        import { useSharedValue } from 'react-native-reanimated';
        export const useOffset = (initialOffset = 0) => {
          const offset = useSharedValue(initialOffset);
          return { offset };
        };
        function useInput(): number { return 40; }
        export function useLive() {
          const input = useInput();
          return useOffset(input);
        }`,
    });
    expect(statusOf(port, 'useOffset')).toBe('ported');
    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
    const hooks = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    expect(hooks.useOffset().value.offset.value).toBe(0);
    const input = ref(5);
    const result = hooks.useOffset(computed(() => input.value));
    const offset = result.value.offset;
    expect(offset.value).toBe(5);
    input.value = 20;
    expect(result.value.offset).toBe(offset);
    expect(offset.value).toBe(5);
  });

  it('recomputes the default when Vue invalidates a supplied argument', async () => {
    const port = portSource('hook-defaults/computed', { 'index.ts': SOURCE });
    const hooks = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    expect(hooks.useMissing().value).toBe(42);
    const input = ref<number>();
    const result = hooks.useSize(computed(() => input.value));
    expect(result.value).toBe(42);
    input.value = 21;
    expect(result.value).toBe(21);
    input.value = undefined;
    expect(result.value).toBe(42);
  });

  it('falls back only for undefined, including after an update', async () => {
    const port = portSource(
      'hook-defaults/live',
      { 'index.ts': SOURCE },
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'useSize')).toBe('ported');
    const hooks = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    expect(hooks.useSize().current).toBe(42);
    const size: { current: number | null | undefined } = { current: 0 };
    const result = hooks.useSize(size);
    expect(result.current).toBe(0);
    size.current = undefined;
    expect(result.current).toBe(42);
    size.current = null;
    expect(result.current).toBeNull();
  });
});
