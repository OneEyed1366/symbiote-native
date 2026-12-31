// A hook another file re-exports is still a hook behind the entry, not a component file
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { PORT_TARGET } from '../port-package';
import { portSource } from '../rules-harness';

const FILES = {
  'index.ts': "export * from './hooks';",
  'hooks.ts': "export { useTick } from './utils/use-tick';",
  'utils/use-tick.ts': [
    "import { useEffect, useState } from 'react';",
    'export function useTick(interval: number = 500): number {',
    '  const [tick, setTick] = useState(0);',
    '  useEffect(() => {',
    '    const id = setInterval(() => setTick(value => value + 1), interval);',
    '    return () => clearInterval(id);',
    '  }, [interval]);',
    '  return tick;',
    '}',
  ].join('\n'),
};

describe('the entry of a svelte port that re-exports a hook through another file', () => {
  const { outDir, entryOut } = portSource(
    'rune-re-export',
    FILES,
    PORT_TARGET.svelte,
  );
  const entry = readFileSync(join(outDir, entryOut), 'utf8');

  it('names the hook as a value', () => {
    expect(entry).toMatch(/export \{ useTick \} from /);
  });

  it('does not take the rune module for a component file', () => {
    expect(entry).not.toMatch(/default as useTick/);
  });
});
