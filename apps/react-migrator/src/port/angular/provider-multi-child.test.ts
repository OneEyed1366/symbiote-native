import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Component, type OnDestroy, signal } from '@angular/core';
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

const REAL_ANIMATED = fileURLToPath(
  new URL(
    '../../../node_modules/react-native-keyboard-controller/src/animated.tsx',
    import.meta.url,
  ),
);

const ANIMATED_SOURCE = readFileSync(REAL_ANIMATED, 'utf8');

const KEYBOARD_PROVIDER_FILES: Record<string, string> = {
  'index.ts': `
    export { KeyboardProvider } from './animated';
    export { KeyboardContext } from './context';
    export type { KeyboardProviderProps } from './types';
  `,
  'animated.tsx': ANIMATED_SOURCE,
  'context.ts': `
    import { createContext } from 'react';
    export type KeyboardAnimationContext = {
      enabled: boolean;
      animated: { progress: unknown; height: unknown };
      reanimated: { progress: unknown; height: unknown };
      layout: unknown;
      update: () => Promise<void>;
      setKeyboardHandlers: unknown;
      setInputHandlers: unknown;
      setEnabled: (value: boolean) => void;
    };
    export const KeyboardContext = createContext<KeyboardAnimationContext>({
      enabled: false,
      animated: { progress: 0, height: 0 },
      reanimated: { progress: { value: 0 }, height: { value: 0 } },
      layout: { value: null },
      update: async () => undefined,
      setKeyboardHandlers: () => undefined,
      setInputHandlers: () => undefined,
      setEnabled: () => undefined,
    });
  `,
  'bindings.tsx': `
    import React from 'react';
    import { View, type ViewProps } from 'react-native';
    export const FocusedInputEvents = {
      addListener: (_name: string, _cb: () => void) => ({ remove: () => undefined }),
    };
    export const KeyboardControllerViewCommands = {
      synchronizeFocusedInputLayout: (_ref: unknown) => undefined,
    };
    export function KeyboardControllerView({
      enabled,
      children,
    }: ViewProps & { enabled?: boolean }) {
      return (
        <View testID={enabled ? 'kcv-enabled' : 'kcv-disabled'}>
          {children}
        </View>
      );
    }
  `,
  'internal.ts': `
    import { useRef } from 'react';
    export function useAnimatedValue(initial: number) {
      return useRef({ value: initial }).current;
    }
    export function useEventHandlerRegistration(_ref: unknown) {
      return () => undefined;
    }
  `,
  'module.ts': `
    export const KeyboardController = {
      preload: () => undefined,
    };
  `,
  'reanimated.ts': `
    export function useAnimatedKeyboardHandler(_handlers: unknown, _deps: unknown[]) {
      return undefined;
    }
    export function useFocusedInputLayoutHandler(_handlers: unknown, _deps: unknown[]) {
      return undefined;
    }
  `,
  'types.ts': `
    import type { ReactNode } from 'react';
    import type { ViewProps } from 'react-native';
    export type FocusedInputLayoutChangedEvent = { target: number };
    export type NativeEvent = { progress: number; height: number };
    export type KeyboardControllerProps = ViewProps & { enabled?: boolean };
    export type KeyboardProviderProps = {
      children: ReactNode;
      statusBarTranslucent?: boolean;
      navigationBarTranslucent?: boolean;
      preserveEdgeToEdge?: boolean;
      enabled?: boolean;
      preload?: boolean;
    };
  `,
};

const PROVIDER_ONLY_SLOT = `
  import React, { createContext } from 'react';
  const Ctx = createContext('init');
  export function OnlySlot({ value, children }: { value: string; children?: React.ReactNode }) {
    return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
  }
`;

const PROVIDER_EMPTY = `
  import React, { createContext } from 'react';
  const Ctx = createContext('init');
  export function EmptyProvider({ value }: { value: string }) {
    return <Ctx.Provider value={value} />;
  }
`;

const NESTED_ROOT_PROVIDERS = `
  import React, { createContext } from 'react';
  import { View } from 'react-native';
  const Outer = createContext('outer');
  const Inner = createContext('inner');
  export function NestedRoot({ children }: { children?: React.ReactNode }) {
    return (
      <Outer.Provider value={'a'}>
        <Inner.Provider value={'b'}>
          <View>{children}</View>
        </Inner.Provider>
      </Outer.Provider>
    );
  }
`;

const MULTI_CHILD_PROVIDER_FILES: Record<string, string> = {
  'index.ts': `
    export { MultiChildProvider } from './provider';
    export { ProviderContext } from './context';
  `,
  'context.ts': `
    import { createContext } from 'react';
    export type IProviderContext = {
      enabled: boolean;
      setEnabled: (value: boolean) => void;
    };
    export const ProviderContext = createContext<IProviderContext>({
      enabled: false,
      setEnabled: () => undefined,
    });
  `,
  'wrapper.tsx': `
    import React from 'react';
    import { View, type ViewProps } from 'react-native';
    export function WrapperView({
      enabled,
      children,
    }: ViewProps & { enabled?: boolean }) {
      return (
        <View testID={enabled ? 'kcv-enabled' : 'kcv-disabled'}>
          {children}
        </View>
      );
    }
  `,
  'provider.tsx': `
    import React, { useMemo, useState } from 'react';
    import { View } from 'react-native';
    import { ProviderContext } from './context';
    import { WrapperView } from './wrapper';
    export function MultiChildProvider({
      enabled: initiallyEnabled = true,
      children,
    }: {
      enabled?: boolean;
      children?: React.ReactNode;
    }) {
      const [enabled, setEnabled] = useState(initiallyEnabled);
      const context = useMemo(() => ({ enabled, setEnabled }), [enabled]);
      return (
        <ProviderContext.Provider value={context}>
          <WrapperView enabled={enabled}>{children}</WrapperView>
          <View testID="provider-sibling" />
        </ProviderContext.Provider>
      );
    }
  `,
};

const tick = (): Promise<void> => new Promise(done => setTimeout(done, 0));

describe('angular provider with sibling views', () => {
  it('ports upstream KeyboardProvider with sibling views and template outlet', () => {
    const ported = portSource(
      'angular-keyboard-provider',
      KEYBOARD_PROVIDER_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'KeyboardProvider')).toBe('ported');
    const entry = ported.entries.find(each => each.name === 'KeyboardProvider');
    expect(entry?.notes).toContain(
      'the app wraps the children in `<ng-template>`',
    );

    const emitted = readFileSync(join(ported.outDir, 'animated.ts'), 'utf8');
    expect(emitted).toContain('KeyboardContext.provide(');
    expect(emitted).toContain('@ContentChild(TemplateRef)');
    expect(emitted).toContain(
      '<ng-container [ngTemplateOutlet]="content ?? null" />',
    );
    expect(emitted).not.toContain('KeyboardControllerViewAnimated');
    expect(emitted).toContain(
      '</KeyboardControllerView><view [symbioteHostProps]="scope.drawn1Props()"></view>',
    );
  });

  it('compiles a multi-child Provider under strict AOT with live context injection and updates', async () => {
    const ported = portSource(
      'angular-multi-child-provider-live',
      MULTI_CHILD_PROVIDER_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'MultiChildProvider')).toBe('ported');

    const aotOut = join(ported.outDir, '..', 'aot');
    buildAngularPort(ported.outDir, ['index.ts'], aotOut, ported.outDir);

    const mod = (await import(join(aotOut, 'index.js'))) as {
      MultiChildProvider: Parameters<typeof registerComposedComponent>[1];
      ProviderContext: {
        read: () => () => {
          enabled: boolean;
          setEnabled: (value: boolean) => void;
        };
      };
    };
    registerComposedComponent('ProbeChild');
    registerComposedComponent('ProviderApp');

    const probe = {
      creates: 0,
      destroys: 0,
      setEnabled: undefined as ((value: boolean) => void) | undefined,
    };

    @Component({
      selector: 'ProbeChild',
      standalone: true,
      imports: [SYMBIOTE_ELEMENTS],
      template: `<text [testID]="'probe-text'">{{ label() }}</text>`,
    })
    class ProbeChild implements OnDestroy {
      private readonly ctx = mod.ProviderContext.read();
      label = () => {
        const current = this.ctx();
        probe.setEnabled = current.setEnabled;
        return current.enabled ? 'ctx:on' : 'ctx:off';
      };
      constructor() {
        probe.creates += 1;
      }
      ngOnDestroy(): void {
        probe.destroys += 1;
      }
    }

    @Component({
      selector: 'ProviderApp',
      standalone: true,
      imports: [mod.MultiChildProvider as never, ProbeChild],
      template: `
        <MultiChildProvider [enabled]="initiallyEnabled()">
          <ng-template>
            <ProbeChild />
          </ng-template>
        </MultiChildProvider>
      `,
    })
    class App {
      initiallyEnabled = signal(true);
    }

    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const root = 91_205;
    mount(root, App);

    const findByTestId = (id: string) =>
      live.findAllLive(live.appRoot(), node => node.props.testID === id)[0];

    try {
      await tick();
      expect(findByTestId('kcv-enabled')).toBeDefined();
      expect(findByTestId('provider-sibling')).toBeDefined();
      expect(findByTestId('probe-text')).toBeDefined();
      expect(probe.creates).toBe(1);
      expect(probe.destroys).toBe(0);
      expect(live.serialize(live.appRoot())).toContain('ctx:on');

      // Updating context via the provided setter updates both wrapper and consumer in place
      probe.setEnabled?.(false);
      await tick();
      expect(findByTestId('kcv-disabled')).toBeDefined();
      expect(live.serialize(live.appRoot())).toContain('ctx:off');
      expect(probe.creates).toBe(1);
      expect(probe.destroys).toBe(0);
    } finally {
      unmount(root);
    }
    expect(probe.destroys).toBe(1);
  });

  it('refuses a provider with only children and no view', () => {
    const ported = portSource(
      'angular-provider-only-slot',
      { 'index.tsx': PROVIDER_ONLY_SLOT },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'OnlySlot')).toBe('Provider without a single view');
  });

  it('refuses an empty provider with no views', () => {
    const ported = portSource(
      'angular-provider-empty',
      { 'index.tsx': PROVIDER_EMPTY },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'EmptyProvider')).toBe(
      'Provider without a single view',
    );
  });

  it('refuses nested root providers', () => {
    const ported = portSource(
      'angular-provider-nested',
      { 'index.tsx': NESTED_ROOT_PROVIDERS },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'NestedRoot')).toBe('nested root providers');
  });
});
