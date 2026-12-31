import '../../slow-compile.fixture';
import { expect, it, vi } from 'vitest';
import { h, nextTick, shallowRef } from '@vue/runtime-core';
import { mount, unmount, type IHostInstance } from '@symbiote-native/vue';
import { setReactNativeHost } from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../../oracle/typecheck.ts';
import { portSource } from '../rules-harness.ts';
import { PORT_TARGET } from '../targets.ts';

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'accepts a native component in an animated factory in %s',
  target => {
    const port = portSource(
      `vue-native-animated-factory-${target}`,
      {
        'index.ts': `
        import type { ComponentType } from 'react';
        import { codegenNativeComponent } from 'react-native';
        interface Props { handlerTags: number[] }
        declare const factory: { create<P extends object>(component: ComponentType<P>): ComponentType<P> };
        const Host = codegenNativeComponent<Props>('NativeDetector');
        export const Wrapped = factory.create(Host);
      `,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'renders the registered host with props, children and its original ref in %s',
  async target => {
    const port = portSource(
      `vue-native-factory-runtime-${target}`,
      {
        'index.ts': `
        import type { ComponentType } from 'react';
        import { codegenNativeComponent } from 'react-native';
        interface Props { testID?: string }
        const factory: { create<P extends object>(component: ComponentType<P>): ComponentType<P> } = { create(component) { return component; } };
        const Host = codegenNativeComponent<Props>('view');
        export const Wrapped = factory.create(Host);
      `,
      },
      target,
    );
    const register = vi.fn(() => 'view');
    setReactNativeHost({ codegenNativeComponent: register });
    const { Wrapped } = await import(
      /* @vite-ignore */ `${port.outDir}/index.ts`
    );
    const live = createLiveTree(installRecordingFabric());
    const handle = shallowRef<IHostInstance | null>(null);
    const root = 91_621;
    try {
      mount(root, {
        render: () =>
          h(Wrapped, { ref: handle, testID: 'factory-host' }, () =>
            h('text', {}, 'child'),
          ),
      });
      await nextTick();
      expect(register).toHaveBeenCalledTimes(1);
      expect(
        live.findLive(
          live.appRoot(),
          node => node.payload.testID === 'factory-host',
        ),
      ).toBeDefined();
      expect(live.texts(live.appRoot())).toEqual(['child']);
      expect(handle.value?.setNativeProps).toBeTypeOf('function');
      handle.value?.setNativeProps({ testID: 'ref-host' });
      await nextTick();
      expect(
        live.findLive(
          live.appRoot(),
          node => node.payload.testID === 'ref-host',
        ),
      ).toBeDefined();
    } finally {
      unmount(root);
    }
    expect(handle.value).toBeNull();
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'accepts an imported native alias in an optional animated factory in %s',
  target => {
    const port = portSource(
      `vue-optional-native-factory-${target}`,
      {
        'index.ts': `
        import type { ComponentType } from 'react';
        import Host from './alias';
        declare const factory: { createAnimatedComponent<P extends object>(component: ComponentType<P>): ComponentType<P> } | undefined;
        export const Wrapped = factory?.createAnimatedComponent(Host);
      `,
        'alias.ts': `export { default } from './host';`,
        'host.ts': `
        import { codegenNativeComponent } from 'react-native';
        export interface Props { handlerTags: number[] }
        export default codegenNativeComponent<Props>('NativeDetector');
      `,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
