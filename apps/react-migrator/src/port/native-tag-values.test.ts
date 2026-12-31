import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each([
  [PORT_TARGET.vueSfc, 'Button.vue'],
  [PORT_TARGET.svelte, 'Button.svelte'],
] as const)(
  'keeps component values for observers of a nested tag in %s',
  (target, file) => {
    const result = portSource(
      `native-tag-observer/${target}`,
      {
        'index.tsx': [
          "import { View as Box, TouchableOpacity as Tap } from 'react-native';",
          'export const Button = ({ disabled, observe }: { disabled: boolean; observe: (value: unknown) => void }) => {',
          '  const Tag = disabled ? Box : Tap;',
          '  observe(Tag);',
          '  return <Box><Tag testID="button" /></Box>;',
          '};',
        ].join('\n'),
      },
      target,
    );
    expect(statusOf(result, 'Button')).toBe('ported');
    const component = readFileSync(join(result.outDir, file), 'utf8');
    expect(component).toContain('disabled ? Box : Tap');
    expect(component).toContain('observe(Tag');
    expect(component).toContain('Tag === Box');
    expect(component).toContain('<touchable-opacity');
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  },
);
