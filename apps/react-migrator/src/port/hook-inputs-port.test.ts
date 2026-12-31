import { computed, ref } from '@vue/runtime-core';
import { expect, it, vi } from 'vitest';
import { PORT_TARGET } from './targets';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { reactiveParamsIn } from './vue-sfc/reactive-arguments';

it('keeps inline callbacks callable but tracks a callback supplied by another hook', () => {
  const root = mkdtempSync(join(import.meta.dirname, '.input-'));
  try {
    const file = join(root, 'hooks.ts');
    writeFileSync(
      file,
      `${wrapper}
      function useWatch() {
        const read = useSource();
        useAnimatedReaction(read, current => current + read());
      }`,
    );
    const positions = reactiveParamsIn([file]);
    expect(positions.get('useAnimatedReaction')).toEqual(new Set([0]));
  } finally {
    rmSync(root, { recursive: true });
  }
});

const register =
  vi.fn<(prepare: () => number, react: (value: number) => number) => void>();
vi.mock('@symbiote-native/reanimated/vue', () => ({
  useAnimatedReaction: register,
}));

const wrapper = `
  import { useAnimatedReaction as useOriginal } from 'react-native-reanimated';
  export const useAnimatedReaction: typeof useOriginal = (prepare, react) => useOriginal(prepare, react);`;
const caller = `
  import { useAnimatedReaction } from './bridge';
  export function useWatch(size: number) {
    const doubled = size * 2;
    useAnimatedReaction(() => doubled, current => current + size);
  }
  function useSize() { return 1; }
  export function useLive() {
    const size = useSize();
    useWatch(size);
  }`;

it.each(['native', 'plain'])(
  'passes live callbacks to the %s hook implementation',
  async variant => {
    const { portSource, statusOf } = await import('./rules-harness');
    const port = portSource(
      `hook-inputs/${variant}`,
      {
        'index.ts': caller,
        'bridge.ts':
          variant === 'native'
            ? wrapper
            : "export { useAnimatedReaction } from 'react-native-reanimated';",
        'bridge.native.ts': wrapper,
      },
      PORT_TARGET.vueTsx,
    );
    expect(statusOf(port, 'useWatch')).toBe('ported');
    const hooks = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const size = ref(3);
    register.mockClear();
    hooks.useWatch(computed(() => size.value));
    const [prepare, react] = register.mock.calls[0];
    expect(prepare()).toBe(6);
    expect(react(4)).toBe(7);
    size.value = 7;
    expect(prepare()).toBe(14);
    expect(react(4)).toBe(11);
    expect(register).toHaveBeenCalledOnce();
  },
);

it('keeps a replaceable callback reactive in a local hook', async () => {
  const { portSource, statusOf } = await import('./rules-harness');
  const port = portSource('hook-inputs/local', {
    'index.ts': `
      export function useRead(read: () => number) { return read(); }
      function useSource() { return () => 1; }
      export function useLive() {
        const read = useSource();
        return useRead(read);
      }`,
  });
  const hooks = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const read = ref(() => 1);
  const result = hooks.useRead(computed(() => read.value));
  expect(result.value).toBe(1);
  read.value = () => 9;
  expect(result.value).toBe(9);
});
