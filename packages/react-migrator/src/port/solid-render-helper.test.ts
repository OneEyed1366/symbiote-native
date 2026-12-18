// As a web view draws its loading and error screens with plain functions
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import { Text, View } from 'react-native';",
    'export const renderLoading = () => (',
    '  <View testID="loading">',
    '    <Text>wait</Text>',
    '  </View>',
    ');',
    'export const renderError = (code: number) => <Text>{`error ${code}`}</Text>;',
    'export function Frame({ code }: { code: number }) {',
    '  return <View>{code === 0 ? renderLoading() : renderError(code)}</View>;',
    '}',
  ].join('\n'),
};

describe('a render helper in a solid port', () => {
  it('keeps its JSX', () => {
    const ported = portSource('solid-render-helper', FILES, PORT_TARGET.solid);

    expect(statusOf(ported, 'Frame')).toBe('ported');
    expect(ported.entries.filter(entry => entry.reason !== undefined)).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
});
