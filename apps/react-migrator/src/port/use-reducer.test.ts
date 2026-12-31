// `useReducer` is a state and a function that folds an action into it, which every target can say
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '@babel/parser';
import { effectScope } from '@vue/runtime-core';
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

describe('useReducer in JavaScript', () => {
  it('dispatches an action through a named reducer in Vue', async () => {
    const ported = portSource('reducer-named-js-runtime', {
      'index.js':
        "import { useReducer } from 'react'; function fold(sum, step) { return sum + step; } export function useSteps() { const [total, add] = useReducer(fold, 0); return { total, add }; }",
    });
    const port: {
      useSteps: () => { value: { total: number; add: (step: number) => void } };
    } = await import(/* @vite-ignore */ join(ported.outDir, 'index.js'));
    const state = effectScope().run(() => port.useSteps());
    expect(state?.value.total).toBe(0);
    state?.value.add(3);
    expect(state?.value.total).toBe(3);
  });

  it.each(TARGETS)('keeps a named reducer valid JavaScript on %s', target => {
    const ported = portSource(
      `reducer-named-js-${target}`,
      {
        'index.js': "export { useSteps } from './steps';",
        'steps.js':
          "import { useReducer } from 'react'; function fold(sum, step) { return sum + step; } export function useSteps() { const [total, add] = useReducer(fold, 0); return { total, add }; }",
      },
      target,
    );
    expect(statusOf(ported, 'useSteps')).toBe('ported');
    const source = readFileSync(join(ported.outDir, 'steps.js'), 'utf8');
    expect(() => parse(source, { sourceType: 'module' })).not.toThrow();
  });

  it.each(TARGETS)('ports an untyped reducer to %s', target => {
    const ported = portSource(
      `reducer-plain-js-${target}`,
      {
        'index.js': "export { useSteps } from './steps';",
        'steps.js':
          "import { useReducer } from 'react'; export function useSteps() { const [total, add] = useReducer((sum, step) => sum + step, 0); return { total, add }; }",
      },
      target,
    );
    expect(statusOf(ported, 'useSteps')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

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
