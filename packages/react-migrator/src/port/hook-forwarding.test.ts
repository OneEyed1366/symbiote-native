import { computed, ref } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const files = {
  'clone.ts': `
    import { useMemo } from 'react';
    export function useClone(offset: number, config?: { size: number }): number {
      return useMemo(() => (config?.size ?? 0) + offset, [config, offset]);
    }
    export function useEmpty(): number { return useClone(1); }`,
  'index.ts': `
    import { useClone } from './clone';
    const EMPTY = { size: 0 };
    function useRemap(config: { size: number }, offset: number): number {
      const copy = { ...config };
      return useClone(offset, copy);
    }
    export function useGesture(config: { size: number } = EMPTY): number {
      return useRemap(config, 3);
    }
    function useInput(): { size: number } { return { size: 1 }; }
    export function useLive(): number {
      const input = useInput();
      return useGesture(input);
    }`,
};

it('tracks a forwarded config through a local copy and reordered hook arguments', async () => {
  const port = portSource('hook-forwarding/live', files);
  expect(statusOf(port, 'useGesture')).toBe('ported');
  expect(statusOf(port, 'useRemap')).toBe('ported');
  const hooks = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const input = ref<{ size: number } | undefined>({ size: 4 });
  const result = hooks.useGesture(computed(() => input.value));
  expect(result.value).toBe(7);
  input.value = { size: 10 };
  expect(result.value).toBe(13);
  input.value = undefined;
  expect(result.value).toBe(3);
});

it('forwards variadic rest parameters reactively across hooks', async () => {
  const port = portSource('hook-forwarding/rest', {
    'index.ts': `
      export function useCompose(mode: number, ...values: number[]): number {
        return values.reduce((sum, value) => sum + value, mode);
      }
      export function useGroup(...values: number[]): number {
        return useCompose(1, ...values);
      }
      function useInput(): number { return 1; }
      export function useLive(): number {
        const size = useInput();
        return useGroup(size);
      }`,
  });
  expect(statusOf(port, 'useGroup')).toBe('ported');
  expect(statusOf(port, 'useCompose')).toBe('ported');
  expect(statusOf(port, 'useLive')).toBe('ported');
  const hooks = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const first = ref(2);
  const second = ref(3);
  const result = hooks.useGroup(
    computed(() => first.value),
    computed(() => second.value),
  );
  expect(result.value).toBe(6);
  first.value = 10;
  expect(result.value).toBe(14);
});

const targets = Object.values(PORT_TARGET).filter(
  target => target !== PORT_TARGET.react,
);

it.each(targets)('keeps forwarded hook signatures consistent in %s', target => {
  const port = portSource(`hook-forwarding/${target}`, files, target);
  expect(statusOf(port, 'useClone')).toBe('ported');
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});
