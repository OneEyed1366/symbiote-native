// A hook that hands its deps list on to an effect: the list is a value, not an array literal
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

const RUNS_ON_A_LIST = [
  "import { useEffect, useMemo } from 'react';",
  'export function useRun(run: () => void, dependencies: readonly unknown[]): number {',
  '  const size = useMemo(() => dependencies.length, dependencies);',
  '  useEffect(() => {',
  '    run();',
  '  }, dependencies);',
  '  return size;',
  '}',
].join('\n');

// Called for what it does while the hook runs, which a port that runs it once does at once
const MEMO_FOR_ITS_EFFECT = [
  "import { useMemo, useRef } from 'react';",
  'export function useFlag(): { current: boolean } {',
  '  const flag = useRef(false);',
  '  useMemo(() => {',
  '    flag.current = true;',
  '  }, []);',
  '  return flag;',
  '}',
].join('\n');

describe.each([
  [
    'a hook whose effect and memo take a deps list handed in',
    RUNS_ON_A_LIST,
    'useRun',
  ],
  [
    'a hook that calls useMemo for what it does',
    MEMO_FOR_ITS_EFFECT,
    'useFlag',
  ],
])('%s', (_title, source, hook) => {
  it.each(TARGETS)('is ported to %s', target => {
    const ported = portSource(
      `effect-deps-${hook}-${target}`,
      { 'index.ts': source },
      target,
    );

    expect(statusOf(ported, hook)).toBe('ported');
  });
});
