import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { portPackage } from '../port-package.ts';
import { PORT_TARGET } from '../targets';

const WAVE2_GH_SRC = fileURLToPath(
  new URL(
    '../../../node_modules/react-native-gesture-handler/src',
    import.meta.url,
  ),
);

const roots: string[] = [];

function portInTemp(files: Record<string, string>) {
  const root = mkdtempSync(
    fileURLToPath(new URL('../../../.solid-host-factory-', import.meta.url)),
  );
  roots.push(root);
  const inDir = join(root, 'in');
  const outDir = join(root, 'out');
  for (const [rel, code] of Object.entries(files)) {
    mkdirSync(dirname(join(inDir, rel)), { recursive: true });
    writeFileSync(join(inDir, rel), code);
  }
  const report = portPackage(inDir, outDir, PORT_TARGET.solid);
  return {
    outDir,
    statusOf: (name: string) => {
      const entry = report.entries.find(each => each.name === name);
      return entry?.reason ?? entry?.status;
    },
  };
}

afterEach(() => {
  while (roots.length > 0)
    rmSync(roots.pop()!, { recursive: true, force: true });
});

const LEGACY_FILES = {
  'handlers/NativeViewGestureHandler.tsx': `
    export const nativeViewProps = ['enabled', 'hitSlop', 'shouldActivateOnStart'] as const;
    export type NativeViewGestureHandlerProps = {
      enabled?: boolean;
      hitSlop?: number;
      shouldActivateOnStart?: boolean;
      testID?: string;
    };
    export function NativeViewGestureHandler(
      _props: NativeViewGestureHandlerProps & {
        ref?: (node: { handlerTag: number } | null) => void;
        children?: unknown;
      },
    ) {
      return null;
    }
  `,
  'handlers/createNativeWrapper.tsx': readFileSync(
    join(WAVE2_GH_SRC, 'handlers/createNativeWrapper.tsx'),
    'utf8',
  ),
  'caller.tsx': [
    "import createNativeWrapper from './handlers/createNativeWrapper';",
    'type IBoxProps = { testID?: string };',
    'const Box = (_props: IBoxProps) => null;',
    "export const WrappedHost = createNativeWrapper<IBoxProps>('view');",
    'export const WrappedBox = createNativeWrapper<IBoxProps>(Box);',
    'export const renderHost = () => <WrappedHost testID="host" />;',
    'export const renderBox = () => <WrappedBox testID="box" />;',
    '',
  ].join('\n'),
  'index.ts': [
    "export { default as createNativeWrapper } from './handlers/createNativeWrapper';",
    "export { WrappedHost, WrappedBox, renderHost, renderBox } from './caller';",
    '',
  ].join('\n'),
};

const V3_FILES = {
  'v3/detectors/index.ts': `
    export enum GestureDetectorType {
      Native = 0,
      Intercepting = 1,
      Virtual = 2,
    }
    export function InterceptingGestureDetector(_props: {
      gesture: unknown;
      children?: unknown;
    }) {
      return null;
    }
  `,
  'v3/detectors/NativeDetector.tsx': `
    export type NativeDetectorProps = {
      gesture: unknown;
      children?: unknown;
      style?: unknown;
    };
    export function NativeDetector(_props: NativeDetectorProps) {
      return null;
    }
  `,
  'v3/detectors/common.ts': `
    import type React from 'react';
    import { Animated } from 'react-native';
    import { NativeDetector, type NativeDetectorProps } from './NativeDetector';
    export const AnimatedNativeDetector: React.ComponentType<NativeDetectorProps> =
      Animated.createAnimatedComponent(NativeDetector);
  `,
  'v3/detectors/VirtualDetector/VirtualDetector.tsx': `
    export function VirtualDetector(_props: {
      gesture: unknown;
      children?: unknown;
    }) {
      return null;
    }
  `,
  'v3/hooks/gestures/index.ts': `
    export function useNativeGesture(config: Record<string, unknown>) {
      return { handlerTag: 7, config };
    }
  `,
  'v3/hooks/gestures/native/NativeTypes.ts': `
    export type NativeGestureConfig = Record<string, unknown>;
  `,
  'v3/hooks/utils.ts': `
    export const NativeWrapperProps = new Set([
      'enabled',
      'hitSlop',
      'shouldActivateOnStart',
    ]);
  `,
  'v3/types/index.ts': `
    export type InternalConfigProps<T> = {
      countNativeAsHandled?: boolean;
    } & Record<string, T>;
  `,
  'v3/types/NativeWrapperType.ts': `
    import type { Ref } from 'react';
    export type WrapperSpecificProperties<T = unknown> = {
      ref?: Ref<T> | undefined;
      onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?: (gesture: unknown) => void;
    };
    export type NativeWrapperProperties<T = unknown> = {
      enabled?: boolean;
      hitSlop?: number;
      shouldActivateOnStart?: boolean;
      testID?: string;
    } & WrapperSpecificProperties<T>;
  `,
  'v3/createNativeWrapper.tsx': readFileSync(
    join(WAVE2_GH_SRC, 'v3/createNativeWrapper.tsx'),
    'utf8',
  ),
  'caller.tsx': [
    "import createNativeWrapper from './v3/createNativeWrapper';",
    'type IBoxProps = { testID?: string };',
    'const Box = (_props: IBoxProps) => null;',
    "export const WrappedHost = createNativeWrapper<object, IBoxProps>('view');",
    'export const WrappedBox = createNativeWrapper<object, IBoxProps>(Box);',
    'export const renderHost = () => <WrappedHost testID="host" />;',
    'export const renderBox = () => <WrappedBox testID="box" />;',
    '',
  ].join('\n'),
  'index.ts': [
    "export { default as createNativeWrapper } from './v3/createNativeWrapper';",
    "export { WrappedHost, WrappedBox, renderHost, renderBox } from './caller';",
    "export { AnimatedNativeDetector } from './v3/detectors/common';",
    '',
  ].join('\n'),
};

describe('Solid host-forwarding factories', () => {
  it('wraps a React Native text input with the target host and preserves the public wrapper type', () => {
    const ported = portInTemp({
      ...LEGACY_FILES,
      'caller.tsx': `
        import createNativeWrapper from './handlers/createNativeWrapper';
        import { TextInput as NativeInput, type TextInputProps } from 'react-native';
        export const WrappedInput = createNativeWrapper<TextInputProps>(NativeInput);
        export type WrappedInput = typeof WrappedInput & NativeInput;
        export const renderInput = () => <WrappedInput value="typed" />;
      `,
      'index.ts': `export { WrappedInput, renderInput } from './caller';`,
    });
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
    const code = readFileSync(join(ported.outDir, 'caller.tsx'), 'utf8');
    expect(code).toMatch(/createNativeWrapper<[^>]+>\(["']text-input["']\)/);
  });

  it('accepts intrinsic tag strings in legacy createNativeWrapper and builds string bases without component JSX', () => {
    const ported = portInTemp(LEGACY_FILES);
    expect(ported.statusOf('createNativeWrapper')).toBe('ported');
    const errors = typecheckPort(ported.outDir, PORT_TARGET.solid);
    expect(errors).toEqual([]);

    const emitted = readFileSync(
      join(ported.outDir, 'handlers/createNativeWrapper.tsx'),
      'utf8',
    );
    expect(emitted).not.toContain('as any');
    expect(emitted).toContain('<NativeView view=');
    expect(emitted).toContain('<Component ');
    expect(emitted).toContain('displayName');
  });

  it('accepts intrinsic tag strings in v3 createNativeWrapper and builds string bases without component JSX', () => {
    const ported = portInTemp(V3_FILES);
    expect(ported.statusOf('createNativeWrapper')).toBe('ported');
    const errors = typecheckPort(ported.outDir, PORT_TARGET.solid);
    expect(errors).toEqual([]);

    const emitted = readFileSync(
      join(ported.outDir, 'v3/createNativeWrapper.tsx'),
      'utf8',
    );
    expect(emitted).not.toContain('as any');
    expect(emitted).toContain('<NativeView view=');
    expect(emitted).toContain('<Component ');
    expect(emitted).toContain('displayName');
  });

  it('keeps a plain component factory parameter un-widened when no string base is forwarded', () => {
    const ported = portInTemp({
      'index.tsx': [
        'import React from "react";',
        'export function wrap<P extends object>(Component: React.ComponentType<P>) {',
        '  const Wrapper = (props: P) => <Component {...props} />;',
        '  Wrapper.displayName = Component?.displayName || "Wrapper";',
        '  return Wrapper;',
        '}',
        '',
      ].join('\n'),
    });
    expect(ported.statusOf('wrap')).toBe('ported');
    const emitted = readFileSync(join(ported.outDir, 'index.tsx'), 'utf8');
    expect(emitted).not.toContain('NativeView');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
});
