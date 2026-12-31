import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const TARGET = PORT_TARGET.vueTsx;
const SOURCE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'const Arrow = ({ label }: { label: string }) => <View testID={label} />;',
  'export const Next = ({ icon: Icon = Arrow }: { icon?: typeof Arrow }) => <Icon label="next" />;',
  'export const Slot = ({ as: Tag }: { as: React.ComponentType<{ label: string }> }) => <Tag label="next" />;',
  'export const Toolbar = () => <Slot as={Arrow} />;',
].join('\n');

describe('component-valued props in Vue TSX', () => {
  it('accepts a ported object component as a default and as an explicit prop', () => {
    const port = portSource('vue-object-tag', { 'index.tsx': SOURCE }, TARGET);
    expect(statusOf(port, 'Next')).toBe('ported');
    expect(statusOf(port, 'Toolbar')).toBe('ported');
    expect(typecheckPort(port.outDir, TARGET)).toEqual([]);
  });

  it('checks the props passed to the selected component', () => {
    const invalid = SOURCE.replace('<Tag label="next"', '<Tag label={42}');
    const port = portSource(
      'vue-invalid-tag',
      { 'index.tsx': invalid },
      TARGET,
    );
    expect(statusOf(port, 'Slot')).toBe('ported');
    expect(typecheckPort(port.outDir, TARGET)).toEqual([
      expect.stringContaining(
        "Type 'number' is not assignable to type 'string'",
      ),
    ]);
  });
});
