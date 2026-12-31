// A spec's `Commands` has to reach the engine after RN's own codegen has run over the port
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { transformSync } from '@babel/core';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const SPEC = [
  "import type { HostComponent, ViewProps } from 'react-native';",
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  "import codegenNativeCommands from 'react-native/Libraries/Utilities/codegenNativeCommands';",
  'export interface NativeProps extends ViewProps {}',
  'export interface NativeCommands {',
  '  goBack: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;',
  '}',
  'export const Commands = codegenNativeCommands<NativeCommands>({',
  "  supportedCommands: ['goBack'],",
  '});',
  "export default codegenNativeComponent<NativeProps>('RNCBox');",
].join('\n');

const CALLER = [
  "import type { HostComponent } from 'react-native';",
  "import { Commands, type NativeProps } from './BoxNativeComponent';",
  'export function back(node: React.ElementRef<HostComponent<NativeProps>>): void {',
  '  Commands.goBack(node);',
  '}',
].join('\n');

// The command takes the node a ref on the native view holds
const SCREEN = [
  "import * as React from 'react';",
  "import Box, { Commands } from './BoxNativeComponent';",
  'export type IHandle = { back: () => void };',
  'export const Screen = React.forwardRef<IHandle>((_props, ref) => {',
  '  const boxRef = React.useRef<React.ElementRef<typeof Box> | null>(null);',
  '  React.useImperativeHandle(ref, () => ({',
  '    back: () => boxRef.current && Commands.goBack(boxRef.current),',
  '  }), []);',
  '  return <Box ref={boxRef} />;',
  '});',
].join('\n');

// The node's type through an alias of the host component, or through the view itself
const OTHER_REF_TYPES = [
  "import * as React from 'react';",
  "import type { HostComponent } from 'react-native';",
  "import Box, { Commands, type NativeProps } from './BoxNativeComponent';",
  'type ComponentType = HostComponent<NativeProps>;',
  'type IEither = React.ElementRef<typeof Box | typeof Box>;',
  'export function aliased(node: React.ElementRef<ComponentType>): void { Commands.goBack(node); }',
  'export function viewed(node: IEither): void { Commands.goBack(node); }',
].join('\n');

const SPEC_FILE = 'BoxNativeComponent.ts';
const codegen = createRequire(import.meta.url)(
  '@react-native/babel-plugin-codegen',
);

// What Metro would bundle for the spec
function bundled(source: string): string {
  const result = transformSync(source, {
    babelrc: false,
    configFile: false,
    filename: `/port/${SPEC_FILE}`,
    parserOpts: { plugins: ['typescript'] },
    plugins: [codegen],
  });
  return result?.code ?? '';
}

it.each([PORT_TARGET.vueTsx, PORT_TARGET.react])(
  'bundles a %s Flow spec with overridden view props',
  target => {
    const port = portSource(
      `flow-native-props-${target}`,
      {
        'index.js': `export { default } from './BoxNativeComponent';`,
        'BoxNativeComponent.js': `// @flow
      import type { ViewProps } from 'react-native';
      import type { BubblingEventHandler } from 'react-native/Libraries/Types/CodegenTypes';
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      type Props = $ReadOnly<{| ...ViewProps, enabled?: boolean, testID?: ?string, onFocus?: BubblingEventHandler<null, 'topFocus'>, onBlur?: BubblingEventHandler<null, 'topBlur'> |}>;
      export default codegenNativeComponent<Props>('RNCBox');`,
      },
      target,
    );
    const spec = readFileSync(join(port.outDir, SPEC_FILE), 'utf8');
    expect(spec).toMatch(/extends ViewProps\b/);
    expect(bundled(spec)).toContain('enabled');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

describe.each([
  PORT_TARGET.react,
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
])('native commands in a %s port', target => {
  const files = { [SPEC_FILE]: SPEC, 'index.ts': CALLER };

  it('are built by the engine, and codegen puts no renderer of React in their place', () => {
    const ported = portSource(`native-commands-${target}`, files, target);
    const output = bundled(
      readFileSync(join(ported.outDir, SPEC_FILE), 'utf8'),
    );

    expect(statusOf(ported, 'back')).toBe('ported');
    expect(output).not.toContain('RendererProxy');
    expect(output).toMatch(/from ["']@symbiote-native\/engine["']/);
  });

  it('take the node a ref on the native view holds', () => {
    const screen = { [SPEC_FILE]: SPEC, 'index.tsx': SCREEN };
    const ported = portSource(`native-commands-ref-${target}`, screen, target);

    expect(statusOf(ported, 'Screen')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('take a node typed through an alias or through the view', () => {
    const typed = { [SPEC_FILE]: SPEC, 'index.ts': OTHER_REF_TYPES };
    const ported = portSource(
      `native-commands-aliases-${target}`,
      typed,
      target,
    );

    expect(statusOf(ported, 'aliased')).toBe('ported');
    expect(statusOf(ported, 'viewed')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('passes a possibly unattached view to the command dispatcher', () => {
    const spec = SPEC.replace(
      'const Commands =',
      'const Commands: NativeCommands =',
    );
    const caller =
      CALLER.replace('back(node:', 'back(node?:') +
      '\nexport function detached() { Commands.goBack(null); }';
    const ported = portSource(
      `pending-command-${target}`,
      { [SPEC_FILE]: spec, 'index.ts': caller },
      target,
    );
    expect(statusOf(ported, 'back')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('leave the port passing tsc', () => {
    const ported = portSource(`native-commands-types-${target}`, files, target);

    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
