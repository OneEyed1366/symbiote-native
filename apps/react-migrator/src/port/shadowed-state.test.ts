// A callback whose parameter has the name of a state still writes that state, not its own parameter
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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

const SELF_ASSIGNMENT = /\b(\w+)(?:\.value)? = \1\b/;

const SOURCE = [
  "import { useEffect, useState } from 'react';",
  'declare function load(): Promise<string>;',
  'declare function listen(listener: (event: { value: string }) => void): { remove(): void };',
  'export function useValue(): string | null {',
  '  const [value, setValue] = useState<string | null>(null);',
  '  useEffect(() => {',
  '    load().then(value => setValue(value));',
  '    const subscription = listen(({ value }) => setValue(value));',
  '    return () => subscription.remove();',
  '  }, []);',
  '  return value;',
  '}',
].join('\n');

describe('a state read in a callback that names its parameter alike', () => {
  it.each(TARGETS)('is written by the port to %s, and type-checks', target => {
    const ported = portSource(
      `shadowed-${target}`,
      { 'index.ts': SOURCE },
      target,
    );

    expect(statusOf(ported, 'useValue')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  // `value = value` type-checks, and writes the parameter over itself
  it.each(TARGETS)('assigns no name to itself in the port to %s', target => {
    const ported = portSource(
      `shadowed-self-${target}`,
      { 'index.ts': SOURCE },
      target,
    );
    const code = readdirSync(ported.outDir)
      .filter(name => name.startsWith('index.'))
      .map(name => readFileSync(join(ported.outDir, name), 'utf8'))
      .join('\n');

    expect(code).not.toMatch(SELF_ASSIGNMENT);
  });
});
