// A class that draws nothing and hands its parent a method, ported to Angular
import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const STOP = [
  "import { Component } from 'react';",
  'export interface IStopProps {',
  '  offset?: number;',
  '  parent?: Component;',
  '}',
  'export default class Stop extends Component<IStopProps> {',
  '  setNativeProps = () => {',
  '    const { parent } = this.props;',
  '    if (parent) {',
  '      parent.forceUpdate();',
  '    }',
  '  };',
  '  render() {',
  '    return null;',
  '  }',
  '}',
].join('\n');

const ported = portSource(
  'angular-headless-class',
  { 'index.ts': "export { default as Stop } from './Stop';", 'Stop.tsx': STOP },
  PORT_TARGET.angular,
);

describe('a class that draws nothing, in an angular port', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Stop')).toBe('ported');
  });

  it('passes tsc', () => {
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
