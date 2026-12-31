// `useRef(init).current` is one instance per component, which a setup that runs once gives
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

const HOLDS_AN_INSTANCE = [
  "import { useRef } from 'react';",
  'export function useCounts() {',
  '  const counts = useRef(new Map<string, number>()).current;',
  '  return (key: string): number => {',
  '    counts.set(key, (counts.get(key) ?? 0) + 1);',
  '    return counts.get(key) ?? 0;',
  '  };',
  '}',
].join('\n');

describe('a hook that keeps one instance in useRef(...).current', () => {
  it.each(TARGETS)('is ported to %s and passes tsc', target => {
    const ported = portSource(
      `stable-ref-${target}`,
      { 'index.ts': HOLDS_AN_INSTANCE },
      target,
    );

    expect(statusOf(ported, 'useCounts')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
