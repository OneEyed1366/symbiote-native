// A props parameter the body never reads takes no props apart, so it is no reason to refuse
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// Angular is left out: it renders only a native root yet, a `<View />` component included
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

const IGNORES_ITS_PROPS = [
  "import { View } from 'react-native';",
  'export type IBoxProps = { label: string };',
  'export function Box(_props: IBoxProps) {',
  '  return <View />;',
  '}',
];

describe('a component that ignores the props it declares', () => {
  it.each(TARGETS)('is ported to %s and passes tsc', target => {
    const ported = portSource(
      `unused-props-${target}`,
      { 'index.tsx': IGNORES_ITS_PROPS.join('\n') },
      target,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
