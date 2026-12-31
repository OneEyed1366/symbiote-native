// A state that nothing sets is read once, so its parts may be taken apart where it is declared
import { join } from 'node:path';
import '../slow-compile.fixture';
import { effectScope } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const CONSTANTS = [
  "import { useState } from 'react';",
  'type IConstants = { isDark: boolean; ratio?: number };',
  'const readConstants = (): IConstants => ({ isDark: true });',
  'export function useSized(): [boolean, number] {',
  '  const [{ isDark, ratio = 2 }] = useState(() => readConstants());',
  '  return [isDark, ratio];',
  '}',
].join('\n');

// A setter that is used makes the parts change, which a single read would miss
const SET_PARTS = [
  "import { useState } from 'react';",
  'export function useParts(): [number, () => void] {',
  '  const [{ count }, setParts] = useState({ count: 0 });',
  '  return [count, () => setParts({ count: count + 1 })];',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe.each(TARGETS)(
  'a state taken apart where it is declared, in %s',
  target => {
    it('ports and typechecks when nothing sets it', () => {
      const ported = portSource(
        `state-pattern/${target}`,
        { 'index.ts': CONSTANTS },
        target,
      );

      expect(statusOf(ported, 'useSized')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('is still refused when a setter changes it', () => {
      const ported = portSource(
        `state-pattern/set/${target}`,
        { 'index.ts': SET_PARTS },
        target,
      );

      expect(statusOf(ported, 'useParts')).toContain('not a plain name');
    });
  },
);

describe('a state taken apart in a Vue port', () => {
  it('hands back its parts, a default filling what is missing', async () => {
    const ported = portSource('state-pattern/vue-run', {
      'index.ts': CONSTANTS,
    });
    const port: { useSized: () => { value: [boolean, number] } } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    const sized = effectScope().run(() => port.useSized());

    expect(sized?.value).toEqual([true, 2]);
  });
});
