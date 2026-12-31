// A component whose props are typed `any` takes an input for each member its body reads
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

// As `UnimplementedView`, where Flow wrote `$FlowFixMe` and conversion leaves `any`
const SOURCE = [
  "import { View } from 'react-native';",
  'export const Stub = (props: any) => (',
  '  <View style={[{ margin: 1 }, props.style]}>{props.children}</View>',
  ');',
].join('\n');

describe('a component with props typed `any`, ported to Angular', () => {
  it('is ported and passes tsc', () => {
    const ported = portSource(
      'angular-any-props',
      { 'index.tsx': SOURCE },
      PORT_TARGET.angular,
    );

    expect(statusOf(ported, 'Stub')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
