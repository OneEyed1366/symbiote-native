import { h, nextTick, shallowRef, type Component } from '@vue/runtime-core';
import {
  FlatList,
  mount,
  unmount,
  type IFlatListHandle,
  type IHostInstance,
} from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const files = {
  'wrap.tsx': `
    import React from 'react';
    import { View } from 'react-native';
    const Detector = ({ children }: React.PropsWithChildren) => <View>{children}</View>;
    export default function wrap<P>(Content: React.ComponentType<P>) {
      const Wrapper = (props: P & {ref?: React.Ref<unknown>}) => {
        const { ref, ...childProps } = props;
        return <Detector><Content {...childProps} ref={ref} /></Detector>;
      };
      return Wrapper;
    }`,
  'index.tsx': `
    import React from 'react';
    import { View, ScrollView as Scroll } from 'react-native';
    import wrap from './wrap';
    const Wrapped = wrap(Scroll);
    export const Scroller = (props: React.PropsWithChildren<{ref?: React.Ref<unknown>}>) => {
      const { children, ...rest } = props;
      return <View><Wrapped {...rest} ref={props.ref}>{children}</Wrapped></View>;
    };`,
};

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'types the exposed handle when the factory reads its own child ref in %s',
  target => {
    const wrapper = files['wrap.tsx']
      .replace(
        'const { ref, ...childProps } = props;',
        `
        const { ...childProps } = props;
        const child = React.useRef<React.ComponentType<P>>(null);
        React.useImperativeHandle(props.ref, () => child.current, [child]);`,
      )
      .replace('ref={ref}', 'ref={child}');
    const port = portSource(
      `wrapper-handle/${target}`,
      {
        'wrap.tsx': wrapper,
        'index.ts': `export { default as wrap } from './wrap';`,
      },
      target,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'wraps native controls without loading React Native components on %s',
  async target => {
    const port = portSource(
      `wrapped-controls/${target}`,
      {
        ...files,
        'index.ts': `
      import { Switch as Toggle, TextInput as Field, RefreshControl as Pull } from 'react-native';
      import wrap from './wrap';
      export const SwitchControl = wrap(Toggle);
      export const InputControl = wrap(Field);
      export const PullControl = wrap(Pull);`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const { SwitchControl } = await import(
      /* @vite-ignore */ `${port.outDir}/index.ts`
    );
    const fabric = installRecordingFabric();
    const root = 91_607;
    try {
      mount(root, {
        render: () => h(SwitchControl, { testID: 'switch-control' }),
      });
      await nextTick();
      expect(
        fabric.find(node => node.props.testID === 'switch-control')?.viewName,
      ).toBe('Switch');
    } finally {
      unmount(root);
    }
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'routes list commands past the detector to the actual scroll node in %s',
  async target => {
    const port = portSource(`list-host-factory/${target}`, files, target);
    const { Scroller }: { Scroller: Component } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const fabric = installRecordingFabric();
    const list = shallowRef<IFlatListHandle | null>(null);
    const root = 91_608;
    try {
      mount(root, {
        render: () =>
          h(
            FlatList<string>,
            {
              ref: list,
              data: ['row'],
              renderScrollComponent: (props: Record<string, unknown>) =>
                h(Scroller, props),
            },
            { item: () => h('text', {}, 'row') },
          ),
      });
      await nextTick();
      const scroll = fabric.find(node => node.viewName === 'RCTScrollView');
      expect(scroll).toBeDefined();
      list.value?.scrollToOffset({ offset: 41, animated: false });
      const command = fabric.commands.find(
        each => each.commandName === 'scrollTo',
      );
      expect(command?.handle).toBe(scroll?.handle);
    } finally {
      unmount(root);
    }
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'forwards a nested wrapper ref to the inner scroll host on %s',
  async target => {
    const port = portSource(`wrapped-scroll/${target}`, files, target);
    expect(statusOf(port, 'wrap')).toBe('ported');
    expect(statusOf(port, 'Scroller')).toBe('ported');
    const { Scroller }: { Scroller: Component } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const live = createLiveTree(installRecordingFabric());
    const handle = shallowRef<Pick<IHostInstance, 'setNativeProps'> | null>(
      null,
    );
    const root = 91_606;
    try {
      mount(root, {
        render: () => h(Scroller, { ref: handle }, () => h('text', {}, 'row')),
      });
      await nextTick();
      handle.value?.setNativeProps({ testID: 'inner-scroll' });
      await nextTick();
      const node = live.findLive(
        live.appRoot(),
        each => each.payload.testID === 'inner-scroll',
      );
      expect(node?.viewName).toBe('RCTScrollView');
      expect(live.texts(live.appRoot())).toEqual(['row']);
    } finally {
      unmount(root);
    }
    expect(handle.value).toBeNull();
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
