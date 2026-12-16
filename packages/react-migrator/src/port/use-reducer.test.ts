// `useReducer` is a state and a function that folds an action into it, which every target can say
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

const IMPORTS = "import { useEffect, useMemo, useReducer } from 'react';";
const SUBSCRIBE =
  'declare function subscribe(listener: () => void): { remove(): void };';

// The dispatch goes on as a value, as a native listener takes it
const NO_ACTION = [
  IMPORTS,
  SUBSCRIBE,
  'export function useTicks(): number {',
  '  const [ticks, tick] = useReducer((count: number) => count + 1, 0);',
  '  const doubled = useMemo(() => ticks * 2, [ticks]);',
  '  useEffect(() => {',
  '    const subscription = subscribe(tick);',
  '    return () => subscription.remove();',
  '  }, []);',
  '  return doubled;',
  '}',
].join('\n');

const WITH_ACTION = [
  IMPORTS,
  'export function useSteps(): { total: number; add(step: number): void } {',
  '  const [total, add] = useReducer((sum: number, step: number) => sum + step, 0);',
  '  return { total, add };',
  '}',
].join('\n');

const NAMED_REDUCER = [
  IMPORTS,
  'function fold(sum: number, step: number): number {',
  '  return sum + step;',
  '}',
  'export function useFolded(): { total: number; add(step: number): void } {',
  '  const [total, add] = useReducer(fold, 0);',
  '  return { total, add };',
  '}',
].join('\n');

describe.each([
  ['a reducer that takes no action', NO_ACTION, 'useTicks'],
  ['a reducer written in the call, with an action', WITH_ACTION, 'useSteps'],
  ['a reducer that is a function of its own', NAMED_REDUCER, 'useFolded'],
])('useReducer with %s', (_title, source, hook) => {
  it.each(TARGETS)('is ported to %s, and type-checks', target => {
    const ported = portSource(
      `reducer-${hook}-${target}`,
      { 'index.ts': source },
      target,
    );

    expect(statusOf(ported, hook)).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
