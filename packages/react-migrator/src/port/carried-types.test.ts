// A type the adapter twins from react-native stays on the parameter it annotates
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const EVENTED = [
  "import { View } from 'react-native';",
  "import type { NativeSyntheticEvent } from 'react-native';",
  'export const Box = () => {',
  '  const read = (evt: NativeSyntheticEvent<{ done: boolean }>) => String(evt.nativeEvent.done);',
  '  return <View accessibilityLabel={String(read)} />;',
  '};',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

const LOOSE = [
  "import { View } from 'react-native';",
  'export const Box = ({ source }: { source: string | { uri: string } }) => {',
  '  const rate = (source as any).fr;',
  '  return <View accessibilityLabel={String(rate)} />;',
  '};',
].join('\n');

describe.each(TARGETS)('an upstream `as any`, in a %s port', target => {
  it('is kept, so the read behind it still passes tsc', () => {
    const ported = portSource(
      `loose-${target}`,
      { 'index.tsx': LOOSE },
      target,
    );

    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe.each(TARGETS)(
  'a handler typed by a react-native event, in a %s port',
  target => {
    it('keeps the type and passes tsc', () => {
      const ported = portSource(
        `carried-${target}`,
        { 'index.tsx': EVENTED },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
