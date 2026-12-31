import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';
import type { IPortTarget } from './targets';

const NON_REACT = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe('root index.d.ts types and inline native views', () => {
  it.each(NON_REACT)(
    'types a re-exported function from root index.d.ts and its const literals in %s',
    (target: IPortTarget) => {
      const ported = portSource(
        `root-dts-locker-${target}`,
        {
          'index.js': [
            "export * from './src/Locker';",
            "export const UNLOCK = 'UNLOCK';",
            "export const PORTRAIT = 'PORTRAIT';",
          ].join('\n'),
          'src/Locker.js': [
            'export function Locker({ orientation }) {',
            '  return null;',
            '}',
          ].join('\n'),
          'index.d.ts': [
            'export const UNLOCK: string;',
            'export const PORTRAIT: string;',
            'export interface LockerProps {',
            '  orientation: string;',
            '}',
            'export declare const Locker: React.ComponentType<LockerProps>;',
          ].join('\n'),
        },
        target,
      );
      expect(statusOf(ported, 'Locker')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(NON_REACT)(
    'keeps root index.d.ts typeof const references bound when merged in %s',
    (target: IPortTarget) => {
      const ported = portSource(
        `root-dts-typeof-${target}`,
        {
          'index.js': [
            "export * from './src/constants';",
            'export { Locker } from "./src/Locker";',
          ].join('\n'),
          'src/constants.js': [
            "export const UNLOCK = 'UNLOCK';",
            "export const PORTRAIT = 'PORTRAIT';",
          ].join('\n'),
          'src/Locker.js': [
            'export function Locker(props) { return null; }',
          ].join('\n'),
          'index.d.ts': [
            "export declare const UNLOCK: 'UNLOCK';",
            "export declare const PORTRAIT: 'PORTRAIT';",
            'export interface LockerProps {',
            '  orientation: typeof UNLOCK | typeof PORTRAIT;',
            '}',
            'export declare const Locker: React.ComponentType<LockerProps>;',
          ].join('\n'),
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(Object.values(PORT_TARGET))(
    'lowers inline requireNativeComponent to a native view tag in %s',
    (target: IPortTarget) => {
      const ported = portSource(
        `inline-native-view-${target}`,
        {
          'index.js': [
            "import * as React from 'react';",
            "import { requireNativeComponent } from 'react-native';",
            "const RNCFoo = requireNativeComponent('RNCFoo');",
            'export default class Box extends React.Component {',
            '  render() {',
            '    return <RNCFoo>{this.props.children}</RNCFoo>;',
            '  }',
            '}',
          ].join('\n'),
          'index.d.ts': [
            "import * as React from 'react';",
            'declare class Box extends React.Component<{ children?: React.ReactNode }> {}',
            'export default Box;',
          ].join('\n'),
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
});
