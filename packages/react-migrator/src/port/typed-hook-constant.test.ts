// A hook picked by a condition and typed by an alias, where a port no longer returns a tuple
import { describe, expect, it } from 'vitest';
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

const PICKED = [
  "import { useState } from 'react';",
  'export type IUseLoaded = (seed: string) => [boolean, Error | null];',
  'function useRuntime(seed: string): [boolean, Error | null] {',
  "  const [loaded] = useState(seed === 'x');",
  '  return [loaded, null];',
  '}',
  'function useStatic(seed: string): [boolean, Error | null] {',
  "  return [seed === 'y', null];",
  '}',
  'declare const isServer: boolean;',
  'export const useLoaded: IUseLoaded = isServer ? useStatic : useRuntime;',
].join('\n');

it.each(TARGETS)(
  'preserves the public handler signature of a fallback in %s',
  target => {
    const port = portSource(
      `typed-hook-fallback-${target}`,
      {
        'hooks.ts': `
      type Handler<T> = (callbacks: { move(event: T): void }, deps: unknown[]) => () => void;
      const noop = () => () => {};
      export const useHandler: Handler<number> = noop;
    `,
        'index.ts': `
      import { useHandler } from './hooks';
      export const stop = useHandler({ move(event) { event.toFixed(); } }, []);
    `,
      },
      target,
    );
    expect(statusOf(port, 'useHandler')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(TARGETS)(
  'keeps contextual event types on a native hook implementation in %s',
  target => {
    const port = portSource(
      `typed-hook-native-${target}`,
      {
        'index.ts': `
      type Handler<T> = (callbacks: { move(event: T): void }) => (event: T) => void;
      export const useHandler: Handler<number> = handlers => event => handlers.move(event);
    `,
      },
      target,
    );
    expect(statusOf(port, 'useHandler')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(TARGETS)(
  'keeps a reactive caller compatible with the plain twin of a native hook in %s',
  target => {
    const signature =
      'type Handler = (read: () => number) => (event: number) => number;';
    const port = portSource(
      `typed-hook-twins-${target}`,
      {
        'hook.ts': `${signature}
      const noop = () => () => 0;
      export const useListen: Handler = noop;`,
        'hook.native.ts': `${signature}
      export const useListen: Handler = read => event => read() + event;`,
        'index.ts': `
      import { useListen } from './hook';
      function useValue() { return 2; }
      export function useWatch() {
        const value = useValue();
        const listen = useListen(() => value);
        return listen(1);
      }`,
      },
      target,
    );
    expect(statusOf(port, 'useWatch')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

describe('a hook constant picked by a condition and typed by an alias', () => {
  it.each(TARGETS)('is ported to %s, and type-checks', target => {
    const ported = portSource(
      `typed-hook-constant-${target}`,
      { 'index.ts': PICKED },
      target,
    );

    expect(statusOf(ported, 'useLoaded')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
