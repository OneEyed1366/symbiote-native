import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const UNTYPED_PARTITION = `
import { View } from 'react-native';

const SCROLL_KEYS = ['waitFor'] as const;

export function ListWrapper({
  label,
  ...rest
}: {
  label?: string;
  waitFor?: string;
  testID?: string;
}) {
  const listProps = {};
  const scrollProps = {};
  for (const [propName, value] of Object.entries(rest)) {
    if ((SCROLL_KEYS as readonly string[]).includes(propName)) {
      // @ts-ignore upstream ignores indexing into untyped object literals
      scrollProps[propName] = value;
    } else {
      // @ts-ignore upstream ignores indexing into untyped object literals
      listProps[propName] = value;
    }
  }
  return (
    <View testID={label} {...listProps}>
      <View {...scrollProps} />
    </View>
  );
}
`;

describe('untyped object accumulators in vue-sfc', () => {
  it('types untyped empty-object accumulators so computed indexing typechecks', () => {
    const result = portSource(
      'vue-sfc-untyped-object-partition',
      { 'index.tsx': UNTYPED_PARTITION },
      PORT_TARGET.vueSfc,
    );

    expect(statusOf(result, 'ListWrapper')).toBe('ported');
    expect(typecheckPort(result.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });
});
