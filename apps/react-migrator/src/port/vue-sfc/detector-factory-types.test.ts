import '../../slow-compile.fixture';
import { Module } from 'node:module';
import { expect, it, vi } from 'vitest';
import { h, nextTick, shallowRef } from '@vue/runtime-core';
import { mount, unmount, type IHostInstance } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { createAnimatedComponent } from '../../../../reanimated/src/core/animated-component';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

vi.mock(
  'react-native',
  () => import('../../../../reanimated/test-support/react-native'),
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'accepts a specific generic gesture in a conditional detector in %s',
  target => {
    const port = portSource(
      `vue-detector-generic-${target}`,
      {
        'index.tsx': `
        import React from 'react';
        interface Gesture<T> { callback: (data: T) => void }
        interface Props<T> { gesture: Gesture<T>; children?: React.ReactNode }
        export function Required<T>({ children }: Props<T>) { return <>{children}</>; }
        export function Optional<T>({ children }: { gesture?: Gesture<T>; children?: React.ReactNode }) { return <>{children}</>; }
        export function wrap<P>(Component: React.ComponentType<P>, optional: boolean) {
          const ComponentWrapper = (props: P & { ref?: React.Ref<unknown> }) => {
            const { ref, ...childProps } = props;
            const gesture: Gesture<{ x: number }> = { callback: data => { data.x; } };
            const Detector = optional ? Optional : Required;
            return <Detector gesture={gesture}><Component {...childProps} ref={ref} /></Detector>;
          };
          return ComponentWrapper;
        }
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'forwards children and host ref through either conditional detector in %s',
  async target => {
    const port = portSource(
      `vue-conditional-detector-runtime/${target}`,
      {
        'wrap.tsx': `
        import React from 'react';
        import { View } from 'react-native';
        const First = ({ children }: React.PropsWithChildren) => <View testID="first">{children}</View>;
        const Second = ({ children }: React.PropsWithChildren) => <View testID="second">{children}</View>;
        export default function wrap<P>(Component: React.ComponentType<P>, first: boolean) {
          const Wrapper = (props: P & { ref?: React.Ref<unknown> }) => {
            const { ref, ...childProps } = props;
            const Detector = first ? First : Second;
            return <Detector><Component {...childProps} ref={ref} /></Detector>;
          };
          return Wrapper;
        }
      `,
        'index.ts': `
        import { ScrollView } from 'react-native';
        import wrap from './wrap';
        export const FirstScroll = wrap(ScrollView, true);
        export const SecondScroll = wrap(ScrollView, false);
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const components = await import(
      /* @vite-ignore */ `${port.outDir}/index.ts`
    );
    const root = 91_643;
    for (const [component, name] of [
      [components.FirstScroll, 'first'],
      [components.SecondScroll, 'second'],
    ] as const) {
      const live = createLiveTree(installRecordingFabric());
      const handle = shallowRef<{ $el: IHostInstance } | null>(null);
      try {
        mount(root, {
          render: () =>
            h(component, { ref: handle }, () => h('text', {}, 'row')),
        });
        await nextTick();
        handle.value?.$el.setNativeProps({ testID: `inner-${name}` });
        await nextTick();
        const nodes: unknown[] = [];
        live.walkLive(live.appRoot(), node =>
          nodes.push({ view: node.viewName, props: node.payload }),
        );
        expect(
          live.findLive(live.appRoot(), node => node.payload.testID === name),
          JSON.stringify({ name, nodes }),
        ).toBeDefined();
        expect(
          live.findLive(
            live.appRoot(),
            node => node.payload.testID === `inner-${name}`,
          ),
        ).toBeDefined();
        expect(live.texts(live.appRoot())).toEqual(['row']);
      } finally {
        unmount(root);
      }
      expect(handle.value).toBeNull();
    }
  },
);

it('rejects a conditional detector missing a required prop in vue-tsx', () => {
  const port = portSource(
    'vue-detector-required-prop',
    {
      'index.tsx': `
      import React from 'react';
      type DetectorProps<T> = { gesture: T; requiredFlag: string; children?: React.ReactNode };
      export function First<T>({ children }: DetectorProps<T>) { return <>{children}</>; }
      export function Second<T>({ children }: DetectorProps<T>) { return <>{children}</>; }
      export function wrap<P>(Component: React.ComponentType<P>, first: boolean) {
        const Wrapper = (props: P & { ref?: React.Ref<unknown> }) => {
          const { ref, ...childProps } = props;
          const Detector = first ? First : Second;
          return <Detector gesture={42}><Component {...childProps} ref={ref} /></Detector>;
        };
        return Wrapper;
      }
    `,
    },
    PORT_TARGET.vueTsx,
  );
  expect(port.entries.filter(entry => entry.status === 'refused')).toEqual([]);
  expect(
    typecheckPort(port.outDir, PORT_TARGET.vueTsx).some(error =>
      error.includes('requiredFlag'),
    ),
  ).toBe(true);
});

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'uses a class-returning animated wrapper as a component with a ref in %s',
  async target => {
    const port = portSource(
      `vue-animated-class-wrapper-${target}`,
      {
        'animated.tsx': `
        import React from 'react';
        import { animated } from './factory';
        export class Wrap extends React.Component<{ children?: React.ReactNode }> {
          render() { return React.cloneElement(React.Children.only(this.props.children)); }
        }
        export const AnimatedWrap = animated?.default?.createAnimatedComponent(Wrap) ?? Wrap;
      `,
        'factory.ts': `
        import type { ComponentType, ComponentClass } from 'react';
        type Package = { default: { createAnimatedComponent<P extends object>(component: ComponentType<P>): ComponentClass<P> } };
        let animated: Package | undefined;
        try { animated = require('react-native-reanimated') as Package; } catch { animated = undefined; }
        export { animated };
      `,
        'hooks.ts': `export function useHandler() { return (_value: unknown) => {}; }`,
        'index.tsx': `
        import React from 'react';
        import { AnimatedWrap, Wrap } from './animated';
        import { useHandler } from './hooks';
        export const Detector = (props: { enabled: boolean; children?: React.ReactNode }) => {
          const refHandler = useHandler();
          if (props.enabled) return <AnimatedWrap ref={refHandler}>{props.children}</AnimatedWrap>;
          return <Wrap ref={refHandler}>{props.children}</Wrap>;
        };
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const adapter = await import('@symbiote-native/reanimated/vue');
    expect(adapter.default.createAnimatedComponent).toBe(
      createAnimatedComponent,
    );
    const load = vi.fn((_name: string) => adapter);
    const originalLoad = Reflect.get(Module, '_load');
    Reflect.set(Module, '_load', (name: string, ...args: unknown[]) => {
      if (name === '@symbiote-native/reanimated/vue') return load(name);
      return Reflect.apply(originalLoad, Module, [name, ...args]);
    });
    const root = 91_642;
    try {
      const { AnimatedWrap, Wrap } = await import(
        /* @vite-ignore */ `${port.outDir}/animated.ts`
      );
      expect(AnimatedWrap).toBe(Wrap);
      expect(load).toHaveBeenCalledWith('@symbiote-native/reanimated/vue');
      const live = createLiveTree(installRecordingFabric());
      const handle = shallowRef<IHostInstance | null>(null);
      mount(root, {
        render: () =>
          h(AnimatedWrap, {
            ref: handle,
            children: h('view', { testID: 'wrapped-host' }),
          }),
      });
      await nextTick();
      handle.value?.setNativeProps({ testID: 'ref-host' });
      await nextTick();
      expect(
        live.findLive(
          live.appRoot(),
          node => node.payload.testID === 'ref-host',
        ),
      ).toBeDefined();
      unmount(root);
      expect(handle.value).toBeNull();
    } finally {
      unmount(root);
      Reflect.set(Module, '_load', originalLoad);
    }
  },
);
