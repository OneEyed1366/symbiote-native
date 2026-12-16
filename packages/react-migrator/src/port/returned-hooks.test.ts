// A hook that returns what `useMemo` made is read the same as one that names it first
import { join } from 'node:path';
import '../slow-compile.fixture';
import { effectScope } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const RETURNED_MEMO = [
  "import { useMemo, useState } from 'react';",
  'export function useLabel(prefix: string): { text: string } {',
  '  const [count] = useState(3);',
  '  return useMemo(() => ({ text: `${prefix}${count}` }), [prefix, count]);',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe.each(TARGETS)('a hook returning a memo, ported to %s', target => {
  it('ports and typechecks', () => {
    const ported = portSource(
      `returned-hooks/${target}`,
      { 'index.ts': RETURNED_MEMO },
      target,
    );

    expect(statusOf(ported, 'useLabel')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe('a hook returning a memo, ported to Vue', () => {
  it('hands back what the memo made', async () => {
    const ported = portSource('returned-hooks/vue-run', {
      'index.ts': RETURNED_MEMO,
    });
    const port: { useLabel: (prefix: string) => { value: { text: string } } } =
      await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));

    const label = effectScope().run(() => port.useLabel('n='));

    expect(label?.value.text).toBe('n=3');
  });
});
