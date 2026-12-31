import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const files = {
  'index.ts': `
    import { useRef } from 'react';
    export const created: number[] = [];
    export function useCell(initial: number): { value: number } {
      const ref = useRef<{ value: number } | null>(null);
      if (ref.current === null) {
        created.push(initial);
        ref.current = { value: initial };
      }
      return ref.current;
    }`,
};

it.each(Object.values(PORT_TARGET))(
  'keeps a lazily initialized ref non-null in %s',
  target => {
    const port = portSource(`initialized-ref/${target}`, files, target);
    expect(statusOf(port, 'useCell')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('allocates the initial value once per setup and preserves its identity', async () => {
  const port = portSource('initialized-ref/live', files, PORT_TARGET.vueSfc);
  const api = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const cell = api.useCell(7);
  expect(api.created).toEqual([7]);
  expect(cell.value.value).toBe(7);
  expect(cell.value).toBe(cell.value);
  expect(api.useCell(9).value).not.toBe(cell.value);
  expect(api.created).toEqual([7, 9]);
});
