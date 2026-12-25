import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('rejects a wrong callback type in projected component props', () => {
  const port = portSource(
    'legacy-button-invalid-props',
    {
      'index.tsx': `
      import * as React from 'react';
      import { View } from 'react-native';
      function Inner(props: { onPress?: () => void }) { return <View />; }
      type Props = React.ComponentProps<typeof Inner>;
      export const bad: Props = { onPress: 42 };
    `,
    },
    PORT_TARGET.vueTsx,
  );
  expect(
    typecheckPort(port.outDir, PORT_TARGET.vueTsx).some(error =>
      error.includes('number'),
    ),
  ).toBe(true);
});

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'keeps wrapped component props through an animated button in %s',
  target => {
    const port = portSource(
      `legacy-button-types/${target}`,
      {
        'index.tsx': `
        import * as React from 'react';
        import { Animated, View } from 'react-native';
        type Props = { label?: string; onPress?: () => void };
        function Inner(props: Props) { return <View accessibilityLabel={props.label} />; }
        const AnimatedInner = Animated.createAnimatedComponent<typeof Inner>(Inner);
        export function Button(props: Omit<React.ComponentProps<typeof Inner>, 'label'>) {
          return <AnimatedInner {...props} />;
        }
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
