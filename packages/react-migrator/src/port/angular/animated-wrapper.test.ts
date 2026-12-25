import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Component, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  SYMBIOTE_ELEMENTS,
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const tick = (): Promise<void> => new Promise(done => setTimeout(done, 0));

const KEYBOARD_ANIMATED_FILES: Record<string, string> = {
  'index.ts': `
    export { KeyboardProvider } from './animated';
    export { KeyboardControllerView } from './bindings';
  `,
  'bindings.tsx': `
    import React from 'react';
    import { View, type ViewProps } from 'react-native';
    export function KeyboardControllerView({
      enabled,
      children,
      testID,
    }: ViewProps & { enabled?: boolean }) {
      return (
        <View testID={testID ?? (enabled ? 'kcv-on' : 'kcv-off')}>
          {children}
        </View>
      );
    }
  `,
  'animated.tsx': `
    import React, { useEffect, useRef } from 'react';
    import { Animated } from 'react-native';
    import Reanimated from 'react-native-reanimated';
    import { KeyboardControllerView } from './bindings';
    const KeyboardControllerViewAnimated = Reanimated.createAnimatedComponent(
      Animated.createAnimatedComponent(KeyboardControllerView),
    );
    export function KeyboardProvider({
      enabled = true,
      testID,
      onRef,
      children,
    }: {
      enabled?: boolean;
      testID?: string;
      onRef?: (node: unknown) => void;
      children?: React.ReactNode;
    }) {
      const viewRef = useRef<unknown>(null);
      useEffect(() => {
        onRef?.(viewRef.current);
        return () => {
          onRef?.(viewRef.current);
        };
      }, []);
      return (
        <KeyboardControllerViewAnimated
          ref={viewRef}
          enabled={enabled}
          testID={testID}
        >
          {children}
        </KeyboardControllerViewAnimated>
      );
    }
  `,
};

const GESTURE_DETECTOR_FILES: Record<string, string> = {
  'index.ts': `
    export { GestureDetector } from './GestureDetector';
    export { Wrap, AnimatedWrap } from './Wrap';
  `,
  'reanimatedWrapper.ts': `
    let Reanimated: {
      default: {
        createAnimatedComponent<T>(component: T): T;
      };
    } | undefined;
    try {
      Reanimated = require('react-native-reanimated');
    } catch {
      Reanimated = undefined;
    }
    export { Reanimated };
  `,
  'Wrap.tsx': `
    import React from 'react';
    import { View } from 'react-native';
    import { Reanimated } from './reanimatedWrapper';
    export function Wrap({
      children,
    }: {
      children?: React.ReactNode;
    }) {
      return <View testID="wrap-host">{children}</View>;
    }
    export const AnimatedWrap =
      Reanimated?.default?.createAnimatedComponent(Wrap) ?? Wrap;
  `,
  'GestureDetector.tsx': `
    import React from 'react';
    import { AnimatedWrap, Wrap } from './Wrap';
    export function GestureDetector({
      animated,
      observe,
      children,
    }: {
      animated: boolean;
      observe: { current: unknown };
      children?: React.ReactNode;
    }) {
      if (animated) {
        return <AnimatedWrap ref={observe}>{children}</AnimatedWrap>;
      }
      return <Wrap ref={observe}>{children}</Wrap>;
    }
  `,
};

const ANIMATED_ONLY_IMPORT_FILES: Record<string, string> = {
  'index.ts': `export { Detector } from './Detector';`,
  'reanimatedWrapper.ts': GESTURE_DETECTOR_FILES['reanimatedWrapper.ts'],
  'Wrap.tsx': GESTURE_DETECTOR_FILES['Wrap.tsx'],
  'Detector.tsx': `
    import React from 'react';
    import { AnimatedWrap } from './Wrap';
    export function Detector({
      observe,
      children,
    }: {
      observe: (node: unknown) => void;
      children?: React.ReactNode;
    }) {
      return <AnimatedWrap ref={observe}>{children}</AnimatedWrap>;
    }
  `,
};

const MISMATCHED_FALLBACK_FILES: Record<string, string> = {
  'index.ts': `export { AnimatedWrap } from './Wrap';`,
  'reanimatedWrapper.ts': GESTURE_DETECTOR_FILES['reanimatedWrapper.ts'],
  'Wrap.tsx': `
    import React from 'react';
    import { View } from 'react-native';
    import { Reanimated } from './reanimatedWrapper';
    export const Wrap = () => <View testID="wrap" />;
    export const OtherView = () => <View testID="other" />;
    export const AnimatedWrap =
      Reanimated?.default?.createAnimatedComponent(Wrap) ?? OtherView;
  `,
};

const FOREIGN_WRAPPER_FILES: Record<string, string> = {
  'index.ts': `export { ForeignWrap, StubBridgeWrap } from './Wrap';`,
  'foreignBridge.ts': `
    export const Reanimated = {
      default: {
        createAnimatedComponent<T>(component: T): T {
          return component;
        },
      },
    };
  `,
  'Wrap.tsx': `
    import React from 'react';
    import { View } from 'react-native';
    import { Reanimated } from './foreignBridge';
    const FakeAnimated = {
      createAnimatedComponent<T>(component: T): T {
        return component;
      },
    };
    export const Wrap = () => <View testID="wrap" />;
    export const ForeignWrap = FakeAnimated.createAnimatedComponent(Wrap);
    export const StubBridgeWrap =
      Reanimated?.default?.createAnimatedComponent(Wrap) ?? Wrap;
  `,
};

const SHADOWED_IMPORT_FILES: Record<string, string> = {
  'index.ts': `export { ShadowedHost } from './Shadowed';`,
  'Shadowed.tsx': `
    import React from 'react';
    import { Animated as RNAnimated, View } from 'react-native';
    import Reanimated from 'react-native-reanimated';
    export const Wrap = () => <View testID="wrap" />;
    export function ShadowedHost() {
      const Animated = {
        createAnimatedComponent: <T,>(component: T): T => component,
      };
      const LocalReanimated = Reanimated;
      void RNAnimated;
      void LocalReanimated;
      const Wrapped = Animated.createAnimatedComponent(Wrap);
      return <Wrapped />;
    }
  `,
};

const SHADOWED_TOP_LEVEL_REANIMATED_FILES: Record<string, string> = {
  'index.ts': `export { ShadowedReanimatedHost } from './Wrap';`,
  'Wrap.tsx': `
    import React from 'react';
    import { View } from 'react-native';
    import Reanimated from 'react-native-reanimated';
    export const Wrap = () => <View testID="wrap" />;
    export function ShadowedReanimatedHost() {
      const Shadow = {
        Reanimated: {
          createAnimatedComponent<T>(component: T): T {
            return component;
          },
        },
      };
      const Reanimated = Shadow.Reanimated;
      const Wrapped = Reanimated.createAnimatedComponent(Wrap);
      return <Wrapped />;
    }
  `,
};

const REANIMATED_NATIVE_COMMAND_FILES: Record<string, string> = {
  'index.ts': `
    export { KeyboardProvider } from './animated';
    export { KeyboardControllerView, KeyboardControllerViewCommands } from './bindings';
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
    import type * as React from 'react';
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
    import type * as React from 'react';
    import type { KeyboardControllerProps } from './types';
    const KeyboardControllerViewNativeComponentModule = require('./specs/KeyboardControllerViewNativeComponent');
    export const KeyboardControllerView: React.FC<KeyboardControllerProps> =
      KeyboardControllerViewNativeComponentModule.default;
    export const KeyboardControllerViewCommands =
      KeyboardControllerViewNativeComponentModule.Commands;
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

describe('angular animated component wrappers', () => {
  it('unwraps nested Animated/Reanimated createAnimatedComponent targets for strict AOT and live refs', async () => {
    const port = portSource(
      'angular-kc-animated-wrapper',
      KEYBOARD_ANIMATED_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'KeyboardProvider')).toBe('ported');

    const emitted = readFileSync(join(port.outDir, 'animated.ts'), 'utf8');
    expect(emitted).not.toContain('KeyboardControllerViewAnimated');
    expect(emitted).toContain('<KeyboardControllerView #root');
    expect(emitted).toContain('rootNode: KeyboardControllerView | null');
    expect(emitted).not.toContain('createAnimatedComponent');

    const aotOut = join(port.outDir, '..', 'aot');
    buildAngularPort(port.outDir, ['index.ts'], aotOut, port.outDir);

    const mod = (await import(/* @vite-ignore */ join(aotOut, 'index.js'))) as {
      KeyboardProvider: Parameters<typeof registerComposedComponent>[1];
      KeyboardControllerView: new (...args: never[]) => unknown;
    };
    const seen: unknown[] = [];

    @Component({
      selector: 'kc-animated-host',
      standalone: true,
      imports: [mod.KeyboardProvider as never, ...SYMBIOTE_ELEMENTS],
      template: `<KeyboardProvider
        [enabled]="enabled()"
        testID="kc-live"
        [onRef]="onRef"
        ><view testID="kc-child"
      /></KeyboardProvider>`,
    })
    class Host {
      enabled = signal(true);
      onRef = (node: unknown) => seen.push(node);
    }

    registerComposedComponent('kc-animated-host');
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const root = 91_401;
    mount(root, Host);
    try {
      await tick();
      expect(seen.at(-1)).toBeInstanceOf(mod.KeyboardControllerView);
      const hostNode = live.findLive(
        live.appRoot(),
        n => n.props.testID === 'kc-live',
      );
      expect(hostNode).not.toBeNull();
      expect(hostNode?.children.map(c => c.props.testID)).toEqual(['kc-child']);
    } finally {
      unmount(root);
    }
    expect(seen.at(-1)).toBeNull();
  });

  it('resolves exported AnimatedWrap to Wrap under strict AOT and preserves live instance identity', async () => {
    const port = portSource(
      'angular-gh-animated-wrap',
      GESTURE_DETECTOR_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'GestureDetector')).toBe('ported');

    const detectorEmitted = readFileSync(
      join(port.outDir, 'GestureDetector.ts'),
      'utf8',
    );
    expect(detectorEmitted).toContain('<Wrap #drawn0');
    expect(detectorEmitted).not.toContain('drawn0Node: AnimatedWrap');

    const wrapEmitted = readFileSync(join(port.outDir, 'Wrap.ts'), 'utf8');
    expect(wrapEmitted).toContain('export const AnimatedWrap = Wrap;');
    expect(wrapEmitted).not.toContain('createAnimatedComponent');

    const aotOut = join(port.outDir, '..', 'aot');
    buildAngularPort(port.outDir, ['index.ts'], aotOut, port.outDir);

    const mod = (await import(/* @vite-ignore */ join(aotOut, 'index.js'))) as {
      GestureDetector: Parameters<typeof registerComposedComponent>[1];
      Wrap: new (...args: never[]) => unknown;
      AnimatedWrap: unknown;
    };
    expect(mod.AnimatedWrap).toBe(mod.Wrap);

    const observe: { current: unknown } = { current: null };

    @Component({
      selector: 'gh-animated-wrap-host',
      standalone: true,
      imports: [mod.GestureDetector as never, ...SYMBIOTE_ELEMENTS],
      template: `<GestureDetector [animated]="true" [observe]="observe"
        ><view testID="gd-child"
      /></GestureDetector>`,
    })
    class Host {
      observe = observe;
    }

    registerComposedComponent('gh-animated-wrap-host');
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const root = 91_402;
    mount(root, Host);
    try {
      await tick();
      expect(observe.current).toBeInstanceOf(mod.Wrap);
      const wrapHost = live.findLive(
        live.appRoot(),
        n => n.props.testID === 'wrap-host',
      );
      expect(wrapHost).not.toBeNull();
      expect(wrapHost?.children.map(c => c.props.testID)).toEqual(['gd-child']);
    } finally {
      unmount(root);
    }
    expect(observe.current).toBeNull();
  });

  it('imports the wrapped component when only the animated wrapper is imported', async () => {
    const port = portSource(
      'angular-animated-only-import',
      ANIMATED_ONLY_IMPORT_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Detector')).toBe('ported');

    const emitted = readFileSync(join(port.outDir, 'Detector.ts'), 'utf8');
    expect(emitted).toContain('<Wrap #root');
    expect(emitted).toContain('Wrap');
    expect(emitted).not.toContain('rootNode: AnimatedWrap');

    const aotOut = join(port.outDir, '..', 'aot');
    buildAngularPort(port.outDir, ['index.ts'], aotOut, port.outDir);
  });

  it('leaves createAnimatedComponent alone when nullish fallback differs from the wrapped target', () => {
    const port = portSource(
      'angular-mismatched-fallback',
      MISMATCHED_FALLBACK_FILES,
      PORT_TARGET.angular,
    );
    const wrapEmitted = readFileSync(join(port.outDir, 'Wrap.ts'), 'utf8');
    expect(wrapEmitted).toContain('createAnimatedComponent');
  });

  it('leaves foreign createAnimatedComponent wrappers and unverified bridge objects untouched', () => {
    const port = portSource(
      'angular-foreign-wrapper',
      FOREIGN_WRAPPER_FILES,
      PORT_TARGET.angular,
    );
    const wrapEmitted = readFileSync(join(port.outDir, 'Wrap.ts'), 'utf8');
    expect(wrapEmitted).toContain('FakeAnimated.createAnimatedComponent(Wrap)');
    expect(wrapEmitted).toContain('createAnimatedComponent(Wrap) ?? Wrap');
  });

  it('leaves shadowed local Animated and Reanimated bindings untouched', () => {
    const localPort = portSource(
      'angular-shadowed-local',
      SHADOWED_IMPORT_FILES,
      PORT_TARGET.angular,
    );
    const shadowedEmitted = readFileSync(
      join(localPort.outDir, 'Shadowed.ts'),
      'utf8',
    );
    expect(shadowedEmitted).toContain('createAnimatedComponent');

    const topPort = portSource(
      'angular-shadowed-top-reanimated',
      SHADOWED_TOP_LEVEL_REANIMATED_FILES,
      PORT_TARGET.angular,
    );
    const wrapEmitted = readFileSync(join(topPort.outDir, 'Wrap.ts'), 'utf8');
    expect(wrapEmitted).toContain('Reanimated.createAnimatedComponent(Wrap)');
  });

  it('aligns native view command ref types with the host instance passed by animated.ts', () => {
    const port = portSource(
      'angular-kc-command-ref-type',
      REANIMATED_NATIVE_COMMAND_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'KeyboardProvider')).toBe('ported');
    const bindingsEmitted = readFileSync(
      join(port.outDir, 'bindings.ts'),
      'utf8',
    );
    expect(bindingsEmitted).not.toContain(
      'React.Component<KeyboardControllerProps>',
    );

    const specEmitted = readFileSync(
      join(port.outDir, 'specs', 'KeyboardControllerViewNativeComponent.ts'),
      'utf8',
    );
    expect(specEmitted).toContain('IHostInstance');

    const animatedEmitted = readFileSync(
      join(port.outDir, 'animated.ts'),
      'utf8',
    );
    expect(animatedEmitted).not.toContain('as unknown');
    expect(animatedEmitted).not.toContain('as any');

    const aotOut = join(port.outDir, '..', 'aot');
    buildAngularPort(port.outDir, ['index.ts'], aotOut, port.outDir);
  });

  it('does not synthesize a value import when Wrap is exported only as a type', () => {
    const typeOnlyCases: Array<{ name: string; wrapFile: string }> = [
      {
        name: 'angular-type-only-export-stmt',
        wrapFile: `
          import React from 'react';
          import { View } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          function Wrap() {
            return <View testID="wrap-host" />;
          }
          export type { Wrap };
          export const AnimatedWrap = Reanimated.createAnimatedComponent(Wrap);
        `,
      },
      {
        name: 'angular-type-only-export-spec',
        wrapFile: `
          import React from 'react';
          import { View } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          function Wrap() {
            return <View testID="wrap-host" />;
          }
          export { type Wrap };
          export const AnimatedWrap = Reanimated.createAnimatedComponent(Wrap);
        `,
      },
      {
        name: 'angular-type-only-reexport',
        wrapFile: `
          import React from 'react';
          import { View } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          function Wrap() {
            return <View testID="wrap-host" />;
          }
          export type { Wrap } from './base';
          export const AnimatedWrap = Reanimated.createAnimatedComponent(Wrap);
        `,
      },
    ];

    for (const { name, wrapFile } of typeOnlyCases) {
      const port = portSource(
        name,
        {
          'index.ts': `export { Detector } from './Detector';`,
          'base.ts': `export type Wrap = { enabled?: boolean };`,
          'Wrap.tsx': wrapFile,
          'Detector.tsx': `
            import React from 'react';
            import { AnimatedWrap } from './Wrap';
            export function Detector() {
              return <AnimatedWrap />;
            }
          `,
        },
        PORT_TARGET.angular,
      );
      const emitted = readFileSync(join(port.outDir, 'Detector.ts'), 'utf8');
      expect(emitted, name).not.toMatch(
        /import\s*\{[^}]*\bWrap\b[^}]*\}\s*from\s*['"]\.\/Wrap['"]/,
      );
      expect(emitted, name).not.toContain('<Wrap #');
    }
  });

  it('imports the exported alias name and matches its selector under strict AOT and live refs', async () => {
    const port = portSource(
      'angular-exported-alias-wrap',
      {
        'index.ts': `export { Detector } from './Detector'; export { PublicWrap } from './Wrap';`,
        'reanimatedWrapper.ts': GESTURE_DETECTOR_FILES['reanimatedWrapper.ts'],
        'Wrap.tsx': `
          import React from 'react';
          import { View } from 'react-native';
          import { Reanimated } from './reanimatedWrapper';
          function LocalWrap({ children }: { children?: React.ReactNode }) {
            return <View testID="wrap-alias-host">{children}</View>;
          }
          export { LocalWrap as PublicWrap };
          export const AnimatedWrap =
            Reanimated?.default?.createAnimatedComponent(LocalWrap) ?? LocalWrap;
        `,
        'Detector.tsx': `
          import React, { useEffect, useRef } from 'react';
          import { AnimatedWrap } from './Wrap';
          export function Detector({
            observe,
            children,
          }: {
            observe: { current: unknown };
            children?: React.ReactNode;
          }) {
            const ref = useRef<unknown>(null);
            useEffect(() => {
              observe.current = ref.current;
              return () => {
                observe.current = ref.current;
              };
            }, []);
            return <AnimatedWrap ref={ref}>{children}</AnimatedWrap>;
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Detector')).toBe('ported');
    const emitted = readFileSync(join(port.outDir, 'Detector.ts'), 'utf8');
    expect(emitted).toContain('<PublicWrap');
    expect(emitted).toMatch(
      /import\s*\{[^}]*\bPublicWrap\b[^}]*\}\s*from\s*['"]\.\/Wrap['"]/,
    );
    expect(emitted).not.toContain('LocalWrap');

    const wrapEmitted = readFileSync(join(port.outDir, 'Wrap.ts'), 'utf8');
    expect(wrapEmitted).toContain('export { LocalWrap as PublicWrap }');
    expect(wrapEmitted).toContain("selector: 'LocalWrap, PublicWrap'");

    const aotOut = join(port.outDir, '..', 'aot');
    buildAngularPort(port.outDir, ['index.ts'], aotOut, port.outDir);

    const mod = (await import(/* @vite-ignore */ join(aotOut, 'index.js'))) as {
      Detector: Parameters<typeof registerComposedComponent>[1];
      PublicWrap: new (...args: never[]) => unknown;
    };
    const observe: { current: unknown } = { current: null };

    @Component({
      selector: 'alias-wrap-host',
      standalone: true,
      imports: [mod.Detector as never, ...SYMBIOTE_ELEMENTS],
      template: `<Detector [observe]="observe"
        ><view testID="alias-child"
      /></Detector>`,
    })
    class Host {
      observe = observe;
    }

    registerComposedComponent('alias-wrap-host');
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const root = 91_403;
    mount(root, Host);
    try {
      await tick();
      expect(observe.current).toBeInstanceOf(mod.PublicWrap);
      const wrapHost = live.findLive(
        live.appRoot(),
        n => n.props.testID === 'wrap-alias-host',
      );
      expect(wrapHost).not.toBeNull();
      expect(wrapHost?.children.map(c => c.props.testID)).toEqual([
        'alias-child',
      ]);
    } finally {
      unmount(root);
    }
    expect(observe.current).toBeNull();
  });

  it('unwraps conditional Reanimated.createAnimatedComponent wrapper to the native host view under strict AOT', async () => {
    const port = portSource(
      'angular-conditional-clipping-scroll-view',
      {
        'index.ts': `export { ScrollViewWithBottomPadding } from './ScrollViewWithBottomPadding';`,
        'specs/ClippingScrollViewDecoratorViewNativeComponent.ts': `
          import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
          import type { HostComponent, ViewProps } from 'react-native';
          export interface NativeProps extends ViewProps {
            contentInsetBottom: number;
            contentInsetTop: number;
            applyWorkaroundForContentInsetHitTestBug?: boolean;
          }
          export default codegenNativeComponent<NativeProps>(
            'ClippingScrollViewDecoratorView',
            { interfaceOnly: true },
          ) as HostComponent<NativeProps>;
        `,
        'bindings.ts': `
          import type * as React from 'react';
          import { View, type ViewProps } from 'react-native';
          export type ClippingScrollViewProps = ViewProps & {
            contentInsetBottom?: number;
            contentInsetTop?: number;
            applyWorkaroundForContentInsetHitTestBug?: boolean;
          };
          export const ClippingScrollView =
            View as unknown as React.FC<ClippingScrollViewProps>;
        `,
        'bindings.native.ts': `
          import type * as React from 'react';
          import type { ViewProps } from 'react-native';
          export const ClippingScrollView: React.FC<ViewProps> =
            require('./specs/ClippingScrollViewDecoratorViewNativeComponent').default;
        `,
        'ScrollViewWithBottomPadding.tsx': `
          import React, { useEffect, useRef } from 'react';
          import { Platform, View } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          import { ClippingScrollView } from './bindings';
          const OS = Platform.OS;
          const ReanimatedClippingScrollView =
            OS === 'android'
              ? Reanimated.createAnimatedComponent(ClippingScrollView)
              : ClippingScrollView;
          export function ScrollViewWithBottomPadding({
            applyWorkaroundForContentInsetHitTestBug,
            observe,
            children,
          }: {
            applyWorkaroundForContentInsetHitTestBug?: boolean;
            observe: { current: unknown };
            children?: React.ReactNode;
          }) {
            const innerRef = useRef<unknown>(null);
            useEffect(() => {
              observe.current = innerRef.current;
              return () => {
                observe.current = innerRef.current;
              };
            }, []);
            return (
              <ReanimatedClippingScrollView
                applyWorkaroundForContentInsetHitTestBug={
                  applyWorkaroundForContentInsetHitTestBug
                }
              >
                <View ref={innerRef} testID="clipping-inner">
                  {children}
                </View>
              </ReanimatedClippingScrollView>
            );
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'ScrollViewWithBottomPadding')).toBe('ported');
    const emitted = readFileSync(
      join(port.outDir, 'ScrollViewWithBottomPadding.ts'),
      'utf8',
    );
    expect(emitted).not.toContain('ReanimatedClippingScrollView');
    expect(emitted).toContain('<ClippingScrollViewDecoratorView');
    expect(emitted).toContain('SymbioteHostPropsDirective');
    expect(emitted).not.toContain('imports: [NgComponentOutlet');

    const aotOut = join(port.outDir, '..', 'aot');
    buildAngularPort(port.outDir, ['index.ts'], aotOut, port.outDir);
  });

  it('mounts unwrapped conditional ClippingScrollViewDecoratorView with live child and ref cleanup', async () => {
    const port = portSource(
      'angular-conditional-clipping-live',
      {
        'index.ts': `export { ScrollViewWithBottomPadding } from './ScrollViewWithBottomPadding';`,
        'specs/ClippingScrollViewDecoratorViewNativeComponent.ts': `
          import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
          import type { HostComponent, ViewProps } from 'react-native';
          export interface NativeProps extends ViewProps {
            contentInsetBottom: number;
            contentInsetTop: number;
            applyWorkaroundForContentInsetHitTestBug?: boolean;
          }
          export default codegenNativeComponent<NativeProps>(
            'ClippingScrollViewDecoratorView',
            { interfaceOnly: true },
          ) as HostComponent<NativeProps>;
        `,
        'bindings.ts': `
          import type * as React from 'react';
          import { View, type ViewProps } from 'react-native';
          export const ClippingScrollView = View as unknown as React.FC<ViewProps>;
        `,
        'bindings.native.ts': `
          import ClippingScrollViewSpec from './specs/ClippingScrollViewDecoratorViewNativeComponent';
          export const ClippingScrollView = ClippingScrollViewSpec;
        `,
        'ScrollViewWithBottomPadding.tsx': `
          import React, { useEffect, useRef } from 'react';
          import { Platform, View } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          import { ClippingScrollView } from './bindings';
          const OS = Platform.OS;
          const ReanimatedClippingScrollView =
            OS === 'android'
              ? Reanimated.createAnimatedComponent(ClippingScrollView)
              : ClippingScrollView;
          export function ScrollViewWithBottomPadding({
            applyWorkaroundForContentInsetHitTestBug,
            observe,
            children,
          }: {
            applyWorkaroundForContentInsetHitTestBug?: boolean;
            observe: { current: unknown };
            children?: React.ReactNode;
          }) {
            const innerRef = useRef<unknown>(null);
            useEffect(() => {
              observe.current = innerRef.current;
              return () => {
                observe.current = innerRef.current;
              };
            }, []);
            return (
              <ReanimatedClippingScrollView
                applyWorkaroundForContentInsetHitTestBug={
                  applyWorkaroundForContentInsetHitTestBug
                }
              >
                <View ref={innerRef} testID="clipping-inner">
                  {children}
                </View>
              </ReanimatedClippingScrollView>
            );
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'ScrollViewWithBottomPadding')).toBe('ported');
    const aotOut = join(port.outDir, '..', 'aot');
    buildAngularPort(port.outDir, ['index.ts'], aotOut, port.outDir);

    // `codegenNativeComponent` loads `SourceCode` on import in Node, so inspect the AOT output
    const compiled = readFileSync(
      join(aotOut, 'ScrollViewWithBottomPadding.js'),
      'utf8',
    );
    expect(compiled).toContain('"ClippingScrollViewDecoratorView"');
    expect(compiled).toContain('SymbioteHostPropsDirective');
    expect(compiled).toContain('drawn0Attach');
    expect(compiled).not.toContain('ReanimatedClippingScrollView');
  });

  it('leaves conditional createAnimatedComponent wrappers alone on mismatched branches or unverified receivers', () => {
    const port = portSource(
      'angular-conditional-negative',
      {
        'index.ts': `export { MismatchedWrap, ForeignConditionalWrap } from './Wrap';`,
        'Wrap.tsx': `
          import React from 'react';
          import { Platform, View } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          const FakeAnimated = {
            createAnimatedComponent: <T,>(c: T): T => c,
          };
          export const Base = () => <View testID="base" />;
          export const Other = () => <View testID="other" />;
          export const MismatchedWrap =
            Platform.OS === 'android'
              ? Reanimated.createAnimatedComponent(Base)
              : Other;
          export const ForeignConditionalWrap =
            Platform.OS === 'android'
              ? FakeAnimated.createAnimatedComponent(Base)
              : Base;
        `,
      },
      PORT_TARGET.angular,
    );
    const wrapEmitted = readFileSync(join(port.outDir, 'Wrap.ts'), 'utf8');
    expect(wrapEmitted).toContain('Reanimated.createAnimatedComponent(Base)');
    expect(wrapEmitted).toContain('FakeAnimated.createAnimatedComponent(Base)');
  });

  it('unwraps AnimatedWrap when the reanimated bridge assigns require(...) with a TS type assertion', () => {
    const port = portSource(
      'angular-reanimated-ts-as-bridge',
      {
        'index.ts': `export { Detector } from './Detector';`,
        'reanimatedWrapper.ts': `
          type ReanimatedPackage = {
            default?: { createAnimatedComponent: <T>(c: T) => T };
          };
          let Reanimated: ReanimatedPackage | undefined;
          try {
            Reanimated = require('react-native-reanimated') as ReanimatedPackage;
          } catch {
            Reanimated = undefined;
          }
          export { Reanimated };
        `,
        'Wrap.tsx': `
          import React from 'react';
          import { View } from 'react-native';
          import { Reanimated } from './reanimatedWrapper';
          export class Wrap extends React.Component<{ children?: React.ReactNode }> {
            render() {
              return <View testID="wrap-host">{this.props.children}</View>;
            }
          }
          export const AnimatedWrap =
            Reanimated?.default?.createAnimatedComponent(Wrap) ?? Wrap;
        `,
        'Detector.tsx': `
          import React, { useRef } from 'react';
          import { AnimatedWrap, Wrap } from './Wrap';
          export const Detector = ({ animated }: { animated?: boolean }) => {
            const ref = useRef<Wrap | null>(null);
            return animated ? <AnimatedWrap ref={ref} /> : <Wrap ref={ref} />;
          };
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Detector')).toBe('ported');
    const detectorEmitted = readFileSync(
      join(port.outDir, 'Detector.ts'),
      'utf8',
    );
    expect(detectorEmitted).toContain('<Wrap #drawn0');
    expect(detectorEmitted).not.toContain('drawn0Node: AnimatedWrap');
    const wrapEmitted = readFileSync(join(port.outDir, 'Wrap.ts'), 'utf8');
    expect(wrapEmitted).toContain('export const AnimatedWrap = Wrap;');
  });

  it('prunes an orphaned const Platform.OS alias after removing a conditional createAnimatedComponent wrapper', () => {
    const port = portSource(
      'angular-orphaned-platform-os',
      {
        'index.ts': `export { Scroller } from './Scroller';`,
        'Scroller.tsx': `
          import React from 'react';
          import { Platform, View } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          const OS = Platform.OS;
          const ReanimatedClipping =
            OS === 'android'
              ? Reanimated.createAnimatedComponent(View)
              : View;
          export const Scroller = ({ children }: { children?: React.ReactNode }) => (
            <ReanimatedClipping testID="clip">{children}</ReanimatedClipping>
          );
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Scroller')).toBe('ported');
    const emitted = readFileSync(join(port.outDir, 'Scroller.ts'), 'utf8');
    expect(emitted).not.toContain('ReanimatedClipping');
    expect(emitted).not.toMatch(/\bconst OS = Platform\.OS\b/);
  });
});
