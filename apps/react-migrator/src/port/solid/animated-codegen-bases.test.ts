import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('Solid animated codegen bases', () => {
  it('accepts a native tag in Animated and Reanimated factory declarations', () => {
    const ported = portSource(
      'solid-animated-codegen-bases',
      {
        'spec.ts': [
          'import { codegenNativeComponent } from "react-native";',
          'export type NativeProps = { testID?: string };',
          'export default codegenNativeComponent<NativeProps>("NativeView");',
        ].join('\n'),
        'Host.ts': [
          'export { default } from "./spec";',
          'export type { NativeProps } from "./spec";',
        ].join('\n'),
        'reanimated.ts': [
          'import type { ComponentClass, ComponentType } from "react";',
          'export type ReanimatedPackage = {',
          '  default: {',
          '    createAnimatedComponent<P extends object>(',
          '      component: ComponentType<P>,',
          '      options?: unknown,',
          '    ): ComponentClass<P>;',
          '  };',
          '};',
          'export const Reanimated: ReanimatedPackage | undefined = undefined;',
        ].join('\n'),
        'index.tsx': [
          'import type React from "react";',
          'import { Animated } from "react-native";',
          'import Host, { type NativeProps } from "./Host";',
          'import { Reanimated } from "./reanimated";',
          'export const Lean = (props: NativeProps) => <Host {...props} />;',
          'export const AnimatedHost: React.ComponentType<NativeProps> =',
          '  Animated.createAnimatedComponent(Host);',
          'export const ReanimatedHost =',
          '  Reanimated?.default.createAnimatedComponent(Host);',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );

    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
});
