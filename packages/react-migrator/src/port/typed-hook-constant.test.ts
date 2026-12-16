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
