// A template attribute holds an expression, never markup
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import { Text, View } from 'react-native';",
    "import { Row } from './row';",
    'export function Box() {',
    '  return (',
    '    <View>',
    '      <Row icon={<Text>x</Text>} />',
    '    </View>',
    '  );',
    '}',
  ].join('\n'),
  'row.tsx': [
    "import { View } from 'react-native';",
    'export function Row({ icon }: { icon: unknown }) {',
    '  return <View accessibilityHint={String(icon)} />;',
    '}',
  ].join('\n'),
};

// The shape a web view picks its overlay in
const HELD = {
  'index.tsx': [
    "import { Text, View } from 'react-native';",
    'export function Box({ label }: { label: string }) {',
    '  const overlay = <Text>{label}</Text>;',
    '  return <View>{overlay}</View>;',
    '}',
  ].join('\n'),
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'markup held in a local, in %s',
  target => {
    it('is written where the local stood, and passes tsc', () => {
      const ported = portSource(`jsx-held-${target}`, HELD, target);

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

// Moving the markup down would read `size` after it changed
const READ_EARLY = {
  'index.tsx': [
    "import { Text, View } from 'react-native';",
    'export function Box() {',
    '  let size = 1;',
    '  const mark = <Text>{size}</Text>;',
    '  size = 2;',
    '  return <View accessibilityHint={String(size)}>{mark}</View>;',
    '}',
  ].join('\n'),
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'markup over a changing name, in %s',
  target => {
    it('is not moved, the template would read the later value', () => {
      const ported = portSource(`jsx-early-${target}`, READ_EARLY, target);

      expect(statusOf(ported, 'Box')).toContain('markup in the script');
    });
  },
);

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'markup in an attribute, in %s',
  target => {
    it('refuses that component and still ports the rest of the package', () => {
      const ported = portSource(`jsx-attribute-${target}`, FILES, target);

      expect(statusOf(ported, 'Box')).not.toBe('ported');
      expect(statusOf(ported, 'Row')).toBe('ported');
    });
  },
);
