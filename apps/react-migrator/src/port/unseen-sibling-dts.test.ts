import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { missingExports } from '../oracle/surface';
import { addedErrors, typecheckPort } from '../oracle/typecheck';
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

describe('unseen package sibling declarations and class shapes', () => {
  it.each(NON_REACT)(
    'ports a class render with a side-effecting guard return in %s',
    target => {
      const ported = portSource(
        `sibling-guard-return-${target}`,
        {
          'index.js': [
            "import * as React from 'react';",
            "import { View } from 'react-native';",
            'export default class Box extends React.Component {',
            '  warned = false;',
            '  render() {',
            '    const { mask, children, ...rest } = this.props;',
            '    if (!React.isValidElement(mask)) {',
            '      if (!this.warned) { console.warn("bad mask"); this.warned = true; }',
            '      return <View {...rest}>{children}</View>;',
            '    }',
            '    return <View {...rest}>{mask}{children}</View>;',
            '  }',
            '}',
          ].join('\n'),
        },
        target,
      );
      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(NON_REACT)(
    'lowers React.createElement in a compiled class body in %s',
    target => {
      const ported = portSource(
        `sibling-create-element-${target}`,
        {
          'index.js': [
            "import * as React from 'react';",
            "import { View } from 'react-native';",
            'export class Panel extends React.Component {',
            '  render() {',
            '    const ok = React.isValidElement(this.props.child);',
            '    return React.createElement(View, { style: this.props.style }, ok ? this.props.child : null);',
            '  }',
            '}',
          ].join('\n'),
        },
        target,
      );
      expect(statusOf(ported, 'Panel')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(NON_REACT)(
    'merges sibling .d.ts class/function types and barrel type re-exports in %s',
    target => {
      const ported = portSource(
        `sibling-dts-${target}`,
        {
          'index.js': [
            "export { Widget } from './widget';",
            "export default {} from './widget';".replace(
              "export default {} from './widget';",
              '',
            ),
          ]
            .filter(Boolean)
            .concat("import Widget from './widget';", 'export default Widget;')
            .join('\n'),
          'index.d.ts': [
            "export { Widget, WidgetProps } from './widget';",
            "export { Size, Direction } from './types';",
            'export default Widget;',
          ].join('\n'),
          'types.js': 'export {};',
          'types.d.ts': [
            "export type Direction = 'up' | 'down';",
            'export interface Size { width: number }',
          ].join('\n'),
          'widget.js': [
            "import * as React from 'react';",
            "import { View } from 'react-native';",
            'export default class Widget extends React.Component {',
            '  render() { return React.createElement(View, { style: this.props.style }, this.props.children); }',
            '}',
          ].join('\n'),
          'widget.d.ts': [
            "import * as React from 'react';",
            "import { ViewProps } from 'react-native';",
            "import { Direction } from './types';",
            'export type WidgetProps = ViewProps & { direction?: Direction };',
            'export declare class Widget extends React.Component<WidgetProps> {',
            '  render(): React.JSX.Element;',
            '}',
            'export default Widget;',
          ].join('\n'),
          'util.js': [
            'export const scale = (x, factor) => ({ x: x * factor });',
          ].join('\n'),
          'util.d.ts': [
            'export declare const scale: (x: number, factor: number) => { x: number };',
          ].join('\n'),
        },
        target,
      );
      expect(statusOf(ported, 'Widget')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entryOut = existsSync(join(ported.outDir, ported.entryOut))
        ? ported.entryOut
        : 'index.ts';
      expect(
        missingExports(
          join(ported.outDir, '../in/index.js'),
          join(ported.outDir, entryOut),
          target,
        ),
      ).toEqual([]);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
    'types an untyped empty useRef box from member writes in %s',
    target => {
      const ported = portSource(
        `sibling-untyped-ref-${target}`,
        {
          'index.js': [
            "import { useRef } from 'react';",
            'export function Holder({ value }) {',
            '  const box = useRef({});',
            '  box.current.value = value;',
            '  return null;',
            '}',
          ].join('\n'),
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it('types an untyped function component from root index.d.ts ComponentType in angular', () => {
    const ported = portSource(
      'sibling-untyped-fc-angular',
      {
        'index.js': [
          "import { Locker } from './Locker';",
          'export { Locker };',
          'export default Locker;',
        ].join('\n'),
        'Locker.js': [
          'export function Locker({ orientation, onChange }) {',
          '  return null;',
          '}',
        ].join('\n'),
        'index.d.ts': [
          "import React from 'react';",
          'export interface LockerProps { orientation: string; onChange?: () => void }',
          'export declare const Locker: React.ComponentType<LockerProps>;',
          'export default Locker;',
        ].join('\n'),
        'Locker.d.ts': [
          "import React from 'react';",
          'export interface LockerProps { orientation: string; onChange?: () => void }',
          'export declare const Locker: React.ComponentType<LockerProps>;',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'Locker')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it.each(Object.values(PORT_TARGET))(
    'unwraps an ambient declare module sibling index.d.ts in %s',
    target => {
      const ported = portSource(
        `sibling-ambient-dts-${target}`,
        {
          'index.js': [
            'export const open = () => 1;',
            'export default { open };',
          ].join('\n'),
          'index.d.ts': [
            'declare module "example-picker" {',
            '  type Preset = "low" | "high";',
            '  export interface Options { preset?: Preset }',
            '  export type Result = { ok: boolean };',
            '  export function open(): number;',
            '  export interface Picker { open(): number }',
            '  const Picker: Picker;',
            '  export default Picker;',
            '}',
          ].join('\n'),
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entryOut = existsSync(join(ported.outDir, ported.entryOut))
        ? ported.entryOut
        : 'index.ts';
      expect(
        missingExports(
          join(ported.outDir, '../in/index.js'),
          join(ported.outDir, entryOut),
          target,
        ),
      ).toEqual([]);
    },
  );

  it('does not re-declare types already re-exported from a barrel when unwrapping ambient .d.ts', () => {
    const ported = portSource(
      'sibling-ambient-reexport',
      {
        'types.js': 'export {};',
        'types.d.ts': [
          'export type DeviceId = string;',
          'export interface ScanOptions { allowDuplicates?: boolean }',
        ].join('\n'),
        'index.js': [
          "export type { DeviceId, ScanOptions } from './types';",
        ].join('\n'),
        'index.d.ts': [
          "declare module 'example-ble' {",
          '  export type DeviceId = string;',
          '  export interface ScanOptions { allowDuplicates?: boolean }',
          '  export interface Extra { id: DeviceId; options?: ScanOptions }',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.react,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
    const entryOut = existsSync(join(ported.outDir, ported.entryOut))
      ? ported.entryOut
      : 'index.ts';
    expect(
      missingExports(
        join(ported.outDir, '../in/index.js'),
        join(ported.outDir, entryOut),
        PORT_TARGET.react,
      ),
    ).toEqual([]);
  });
});

describe('addedErrors sanity', () => {
  it('is imported', () => {
    expect(typeof addedErrors).toBe('function');
    expect(typeof typecheckPort).toBe('function');
  });
});
