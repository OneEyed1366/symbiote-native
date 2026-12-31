// A ported hook has to type-check wherever upstream's did
import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const HOOKS = {
  'a tuple': [
    "import { useState } from 'react';",
    'export function usePair(): [string, number] {',
    "  const [name] = useState('one');",
    '  const [count] = useState(1);',
    '  return [name, count];',
    '}',
  ],
  'a state with no initial value': [
    "import { useState } from 'react';",
    'export function useName(): string | undefined {',
    '  const [name] = useState<string>();',
    '  return name;',
    '}',
  ],
};

describe.each(Object.entries(HOOKS))('a hook of %s', (shape, lines) => {
  it.each(Object.values(PORT_TARGET))('type-checks in the %s port', target => {
    const name = `types-${shape.replaceAll(' ', '-')}-${target}`;

    const { outDir } = portSource(
      name,
      { 'index.ts': lines.join('\n') },
      target,
    );

    expect(typecheckPort(outDir, target)).toEqual([]);
  });
});
