import '../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck.ts';
import { portSource } from './rules-harness.ts';
import { PORT_TARGET, type IPortTarget } from './targets.ts';

const NATIVE_COMMAND_FILES: Record<string, string> = {
  'index.ts': `
    export { KeyboardProvider } from './animated';
    export * from './bindings';
    export { PlainConsumer } from './plain';
  `,
  'types.ts': `
    import type { ReactNode } from 'react';
    import type { ViewProps } from 'react-native';
    export type KeyboardControllerProps = ViewProps & { enabled?: boolean };
    export type KeyboardProviderProps = { children?: ReactNode; enabled?: boolean };
  `,
  'specs/KeyboardControllerViewNativeComponent.ts': `
    import type * as React from 'react';
    import type { HostComponent, ViewProps } from 'react-native';
    import codegenNativeCommands from 'react-native/Libraries/Utilities/codegenNativeCommands';
    import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
    export interface NativeProps extends ViewProps {
      enabled?: boolean;
    }
    interface NativeCommands {
      synchronizeFocusedInputLayout: (
        viewRef: React.ElementRef<HostComponent<NativeProps>>,
      ) => void;
    }
    export const Commands: NativeCommands = codegenNativeCommands<NativeCommands>({
      supportedCommands: ['synchronizeFocusedInputLayout'],
    });
    export default codegenNativeComponent<NativeProps>('KeyboardControllerView', {
      interfaceOnly: true,
    }) as HostComponent<NativeProps>;
  `,
  'bindings.ts': `
    import { View } from 'react-native';
    import type { KeyboardControllerProps } from './types';
    export const KeyboardControllerView = View as unknown as React.FC<KeyboardControllerProps>;
    export const KeyboardControllerViewCommands = {
      synchronizeFocusedInputLayout: (
        _ref: React.Component<KeyboardControllerProps> | null,
      ) => {},
    };
  `,
  'bindings.native.ts': `
    import type { KeyboardControllerProps } from './types';
    const KeyboardControllerViewNativeComponentModule = require('./specs/KeyboardControllerViewNativeComponent');
    export const KeyboardControllerView: React.FC<KeyboardControllerProps> =
      KeyboardControllerViewNativeComponentModule.default;
    export const KeyboardControllerViewCommands =
      KeyboardControllerViewNativeComponentModule.Commands;
  `,
  'plain.tsx': `
    import React, { useRef } from 'react';
    import { KeyboardControllerView, KeyboardControllerViewCommands } from './bindings';
    import type { KeyboardControllerProps } from './types';
    export function PlainConsumer() {
      const ref = useRef<React.Component<KeyboardControllerProps>>(null);
      KeyboardControllerViewCommands.synchronizeFocusedInputLayout(ref.current);
      return <KeyboardControllerView ref={ref} enabled />;
    }
  `,
  'animated.tsx': `
    import React, { useCallback, useRef } from 'react';
    import { Animated } from 'react-native';
    import Reanimated from 'react-native-reanimated';
    import {
      KeyboardControllerView,
      KeyboardControllerViewCommands,
    } from './bindings';
    import type { KeyboardControllerProps, KeyboardProviderProps } from './types';
    const KeyboardControllerViewAnimated = Reanimated.createAnimatedComponent(
      Animated.createAnimatedComponent(KeyboardControllerView),
    );
    export function KeyboardProvider({
      enabled = true,
      children,
    }: KeyboardProviderProps) {
      const viewRef = useRef<React.Component<KeyboardControllerProps>>(null);
      const update = useCallback(async () => {
        KeyboardControllerViewCommands.synchronizeFocusedInputLayout(
          viewRef.current,
        );
      }, []);
      void update;
      return (
        <KeyboardControllerViewAnimated ref={viewRef} enabled={enabled}>
          {children}
        </KeyboardControllerViewAnimated>
      );
    }
  `,
};

const TARGET_ADAPTERS: ReadonlyArray<[IPortTarget, string]> = [
  [PORT_TARGET.vueSfc, '@symbiote-native/vue'],
  [PORT_TARGET.vueTsx, '@symbiote-native/vue'],
  [PORT_TARGET.svelte, '@symbiote-native/svelte'],
  [PORT_TARGET.solid, '@symbiote-native/solid'],
  [PORT_TARGET.react, '@symbiote-native/react'],
];

describe('native command stub ref types across targets', () => {
  it('accepts one host ref in the plain and animated React bindings and command', () => {
    const port = portSource(
      'react-native-command-binding',
      NATIVE_COMMAND_FILES,
      PORT_TARGET.react,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  });
  it.each(TARGET_ADAPTERS)(
    'aligns %s web/base command ref parameter with %s IHostInstance',
    (target, adapter) => {
      const port = portSource(
        `native-command-refs-${target}`,
        NATIVE_COMMAND_FILES,
        target,
      );
      const bindings = readFileSync(join(port.outDir, 'bindings.ts'), 'utf8');
      expect(bindings).toContain(
        `synchronizeFocusedInputLayout: (_ref: import("${adapter}").IHostInstance | null)`,
      );
      expect(bindings).not.toContain(
        'React.Component<KeyboardControllerProps>',
      );
    },
  );
});
