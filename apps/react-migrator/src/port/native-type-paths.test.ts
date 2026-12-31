// Types a Flow package takes from deep in react-native, or names with `import()`, as a picker does
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import { View } from 'react-native';",
    "import type { NativeSyntheticEvent } from 'react-native/Libraries/Types/CoreEventTypes';",
    "import type { ViewProps } from 'react-native/Libraries/Components/View/ViewPropTypes';",
    "type ILook = import('react-native').StyleProp<import('react-native').ViewStyle>;",
    'export type IBoxProps = {',
    '  base?: ViewProps;',
    '  itemStyle?: ILook;',
    '  onPick?: (event: NativeSyntheticEvent<{ value: number }>) => void;',
    '};',
    'export function Box(props: IBoxProps) {',
    '  return <View style={props.itemStyle} />;',
    '}',
  ].join('\n'),
};

const NATIVE_EVENT = {
  'index.tsx': [
    "import type * as Native from 'react-native';",
    "import NativeBox, { type NativeProps } from './BoxNativeComponent';",
    'export type IBoxProps = Omit<NativeProps, "testID">;',
    'export function Box(props: IBoxProps) {',
    '  const onPick = (event: Native.NativeSyntheticEvent<{ value: number }>) => props.onPick?.(event);',
    '  return <NativeBox onPick={onPick} />;',
    '}',
    'type IPickEvent = Parameters<NonNullable<IBoxProps["onPick"]>>[0];',
    'export const targetOf = (event: IPickEvent): boolean => event.target.isText;',
  ].join('\n'),
  'BoxNativeComponent.ts': [
    "import type { DirectEventHandler } from 'react-native/Libraries/Types/CodegenTypes';",
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    "import Base, { type BaseProps } from './BaseNativeComponent';",
    'export { Base };',
    'export interface NativeProps extends BaseProps { onPick?: DirectEventHandler<{ value: number }> }',
    "export default codegenNativeComponent<NativeProps>('RNCBox');",
  ].join('\n'),
  'BaseNativeComponent.ts': [
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    'export interface BaseProps { testID?: string }',
    "export default codegenNativeComponent<BaseProps>('RNCBase');",
  ].join('\n'),
};

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
  PORT_TARGET.angular,
];

describe.each(TARGETS)('a type of react-native, in %s', target => {
  it('keeps codegen markers and types a forwarded native event for the adapter', () => {
    const ported = portSource(
      `codegen-event-types/${target}`,
      NATIVE_EVENT,
      target,
    );
    const spec = readFileSync(
      join(ported.outDir, 'BoxNativeComponent.ts'),
      'utf8',
    );

    expect(spec).toContain('DirectEventHandler<');
    expect(spec).toContain('interface NativeProps extends BaseProps');
    expect(spec).not.toContain('INativeSyntheticEvent');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it("is the adapter's own, however the file reached for it", () => {
    const ported = portSource(`native-type-paths/${target}`, FILES, target);
    const written = readdirSync(ported.outDir)
      .filter(name => !name.endsWith('.json'))
      .map(name => readFileSync(join(ported.outDir, name), 'utf8'))
      .join('\n');

    expect(written).not.toMatch(/["']react-native[/"']/);
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
