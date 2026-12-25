import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('preserves the source types of forwarded rest fields read by the component', () => {
  const port = portSource(
    'vue-tsx-button-rest-types',
    {
      'index.tsx': `
      import { View, type ViewStyle } from 'react-native';
      type Props = {
        style?: ViewStyle;
        onPress?: () => void;
        delayLongPress?: number;
        onBegin?: (event: { pointerInside: boolean }) => void;
        testID?: string;
      };
      function takeRest(props: Omit<Props, 'onPress'>) { return props; }
      export function Button(props: Props) {
        const delay = props.delayLongPress ?? 600;
        const { onPress, ...rest } = props;
        const onBegin = (event: { pointerInside: boolean }) => {
          setTimeout(() => onPress?.(), delay);
          props.onBegin?.(event);
        };
        const forwarded = takeRest(rest);
        return <View {...forwarded} onTouchStart={() => onBegin({ pointerInside: true })} />;
      }
    `,
    },
    PORT_TARGET.vueTsx,
  );
  expect(statusOf(port, 'Button')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.vueTsx)).toEqual([]);
});
