// As a date picker with no view keys an effect on a timestamp it computes from a prop
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import { useEffect } from 'react';",
    'type IProps = { value: Date; mode?: string; open: (line: string) => void };',
    'const check = (props: IProps): void => {',
    "  if (!props.value) throw new Error('no value');",
    '};',
    'export function Opener(props: IProps) {',
    '  check(props);',
    "  const { value, mode = 'date', open } = props;",
    '  const stamp = value.getTime();',
    '  useEffect(() => {',
    '    open(`${mode}:${stamp}`);',
    '  }, [mode, stamp, open]);',
    '  return null;',
    '}',
  ].join('\n'),
};

describe('props handed to a check, then a value computed from one, in an angular port', () => {
  // That the value follows the input at run time is checked by the Angular view rules
  it('ports and typechecks', () => {
    const ported = portSource(
      'angular-derived-local',
      FILES,
      PORT_TARGET.angular,
    );

    expect(statusOf(ported, 'Opener')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
