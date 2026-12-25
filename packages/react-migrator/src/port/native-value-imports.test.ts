import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = {
  'index.tsx': [
    "import { View as Box, TouchableOpacity as Tap, type ViewProps } from 'react-native';",
    'export type Props = ViewProps;',
    'export function choose(Box: string, Tap: string, active: boolean) {',
    '  return active ? Tap : Box;',
    '}',
    'export const Button = ({ active }: { active: boolean }) => {',
    '  const Tag = active ? Tap : (Box as unknown as typeof Tap);',
    '  return <Tag testID="button" />;',
    '};',
  ].join('\n'),
};

it.each([
  [PORT_TARGET.react, 'index.tsx'],
  [PORT_TARGET.vueTsx, 'index.tsx'],
  [PORT_TARGET.solid, 'index.tsx'],
  [PORT_TARGET.svelte, 'Button.svelte'],
  [PORT_TARGET.vueSfc, 'Button.vue'],
] as const)(
  'selects native tags through aliased imports in %s',
  (target, file) => {
    const result = portSource(`native-tag-values/${target}`, source, target);
    expect(statusOf(result, 'Button')).toBe('ported');
    const read = (path: string) =>
      readFileSync(join(result.outDir, path), 'utf8');
    const component = read(file);
    expect(component).toContain('<touchable-opacity');
    expect(component).toContain('<view');
    expect(component).not.toMatch(/as (Box|Tap)\b/);
    const module = read(file === 'index.tsx' ? file : 'index.ts');
    expect(module).toContain('active ? Tap : Box');
    expect(module).toContain('export type Props = ViewProps');
  },
);
