// A prop whose name starts with `use` is a value, not a hook, once it is a signal read in a body
import { describe, expect, it } from 'vitest';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const SOURCE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type LoopProps = { useNativeLooping?: boolean };',
  'export const Looped = ({ useNativeLooping = false }: LoopProps) => {',
  '  const looping = React.useMemo(() => (useNativeLooping ? 1 : 0), [useNativeLooping]);',
  '  return <View testID={String(looping)} />;',
  '};',
].join('\n');

describe('a prop named like a hook, in an angular port', () => {
  it('is ported, as its name is no call of a hook', () => {
    const ported = portSource(
      'angular-use-prop',
      { 'index.ts': "export * from './Looped';", 'Looped.tsx': SOURCE },
      PORT_TARGET.angular,
    );

    expect(statusOf(ported, 'Looped')).toBe('ported');
  });
});
