// A prop's default reads names of the module and of its imports, which the component then needs
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const CONSTANTS = "export const MODE = { date: 'date', time: 'time' };";

const PICKER = [
  "import { Text } from 'react-native';",
  "import { MODE } from './constants';",
  "const FALLBACK = 'none';",
  'export function Picker({ mode = MODE.date, label = FALLBACK }: { mode?: string; label?: string }) {',
  '  return <Text accessibilityLabel={label}>{mode}</Text>;',
  '}',
].join('\n');

const TARGETS = [PORT_TARGET.vueSfc, PORT_TARGET.svelte];

describe.each(TARGETS)('a prop default in a %s port', target => {
  it('brings in what it reads', () => {
    const files = { 'index.tsx': PICKER, 'constants.ts': CONSTANTS };
    const { outDir } = portSource(
      `prop-default-names-${target}`,
      files,
      target,
    );

    expect(typecheckPort(outDir, target)).toEqual([]);
  });
});
