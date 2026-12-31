import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('Solid animated component props', () => {
  it('accepts animated props on a platform-selected clipping view', () => {
    const ported = portSource(
      'solid-conditional-animated-props',
      {
        'index.tsx': [
          'import { Platform, View, type ViewProps } from "react-native";',
          'import Reanimated, { useAnimatedProps } from "react-native-reanimated";',
          'const Clipping = (props: ViewProps) => <View {...props} />;',
          'const Selected = Platform.OS === "android"',
          '  ? Reanimated.createAnimatedComponent(Clipping) : Clipping;',
          'export function Box() {',
          '  const animatedProps = useAnimatedProps(() => ({ opacity: 0.5 }));',
          '  return <Selected animatedProps={animatedProps} />;',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );
    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
});
