import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = `
  import { TouchableNativeFeedback as Feedback, View } from 'react-native';
  export function Action() {
    return <Feedback background={Feedback.Ripple('#123456', true)}>
      <View testID="child" />
    </Feedback>;
  }`;

it('keeps a shared style on the single child of React native feedback', () => {
  const port = portSource(
    'react-feedback-child-style',
    {
      'index.tsx': `
      import { TouchableNativeFeedback, View, type ViewStyle } from 'react-native';
      export function Button({ style }: { style?: ViewStyle }) {
        return <TouchableNativeFeedback style={style}><View style={style} /></TouchableNativeFeedback>;
      }`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it.each(Object.values(PORT_TARGET))(
  'uses the feedback tag and its ripple factory together on %s',
  target => {
    const port = portSource(
      `feedback-tag-${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(port, 'Action')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
