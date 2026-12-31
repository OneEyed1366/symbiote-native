import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const files = {
  'index.ts': `
    export const calls: number[] = [];
    function useRegistration(value: number) {
      calls.push(value);
      return value;
    }
    export function useGesture(disabled: boolean, tag: number) {
      let handler;
      if (!disabled) {
        const local = tag + 1;
        handler = useRegistration(local);
      }
      return { handler };
    }`,
};

it.each(Object.values(PORT_TARGET))(
  'keeps a conditional registration in its lexical scope in %s',
  target => {
    const port = portSource(`guarded-registration/${target}`, files, target);
    expect(statusOf(port, 'useGesture')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('skips disabled registration and reads the enabled handler once', async () => {
  const port = portSource(
    'guarded-registration-live',
    files,
    PORT_TARGET.vueTsx,
  );
  const api = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  expect(api.useGesture(true, 10).value.handler).toBeUndefined();
  expect(api.calls).toEqual([]);
  const enabled = api.useGesture(false, 20);
  expect(enabled.value.handler).toBe(21);
  expect(enabled.value.handler).toBe(21);
  expect(api.calls).toEqual([21]);
});
