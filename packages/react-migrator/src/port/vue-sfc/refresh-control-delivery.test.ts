import { defineComponent, h, nextTick } from '@vue/runtime-core';
import { FlatList, mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const files = {
  'index.tsx': `
    import * as React from 'react';
    import { ScrollView } from 'react-native';
    type RefreshProps = { refreshing: boolean; block?: string; testID?: string };
    export function Scroller(props: { refreshControl?: React.ReactElement<RefreshProps> }) {
      const { refreshControl } = props;
      return <ScrollView refreshControl={refreshControl ? React.cloneElement(refreshControl, { block: 'gesture' }) : undefined} />;
    }
  `,
};

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'forwards refresh data through a native scroll factory in %s',
  async target => {
    const port = portSource(
      `vue-refresh-factory/${target}`,
      {
        'wrap.tsx': `
        import * as React from 'react';
        import { View } from 'react-native';
        const Detector = ({ children }: React.PropsWithChildren) => <View>{children}</View>;
        export default function wrap<P>(Content: React.ComponentType<P>) {
          const Wrapper = (props: P & { ref?: React.Ref<unknown> }) => {
            const { ref, ...childProps } = props;
            return <Detector><Content {...childProps} ref={ref} /></Detector>;
          };
          return Wrapper;
        }
      `,
        'index.tsx': `
        import * as React from 'react';
        import { ScrollView, View, type ScrollViewProps as RNScrollViewProps } from 'react-native';
        import wrap from './wrap';
        type Props = RNScrollViewProps & { marker?: string };
        function CustomHost(props: { refreshControl?: React.ReactElement }) {
          return <View testID={props.refreshControl ? 'received' : 'missing'} />;
        }
        export const WrappedCustom = wrap(CustomHost);
        export const GHScrollView = wrap(ScrollView);
        export function Scroller(props: Props) {
          const { refreshControl, ...rest } = props;
          return <GHScrollView {...rest} refreshControl={refreshControl ? React.cloneElement(refreshControl, { block: 'gesture' }) : undefined} />;
        }
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const { Scroller, WrappedCustom, GHScrollView } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const blocks: unknown[] = [];
    const Refresh = defineComponent({
      props: ['block'],
      setup(props) {
        blocks.push(props.block);
        return () => h('refresh-control', { refreshing: false });
      },
    });
    const root = 91_683;
    installRecordingFabric();
    try {
      mount(root, {
        render: () => h(Scroller, { refreshControl: h(Refresh) }),
      });
      await nextTick();
      expect(blocks).toEqual(['gesture']);
    } finally {
      unmount(root);
    }
    const live = createLiveTree(installRecordingFabric());
    try {
      mount(root, {
        render: () => h(WrappedCustom, { refreshControl: h(Refresh) }),
      });
      await nextTick();
      expect(
        live.findLive(
          live.appRoot(),
          node => node.payload.testID === 'received',
        ),
      ).toBeDefined();
    } finally {
      unmount(root);
    }
    installRecordingFabric();
    try {
      mount(root, {
        render: () =>
          h(
            FlatList<string>,
            {
              data: ['row'],
              refreshControl: h(Refresh, { block: 'list' }),
              renderScrollComponent: (props: Record<string, unknown>) =>
                h(GHScrollView, props),
            },
            { item: () => h('text', {}, 'row') },
          ),
      });
      await nextTick();
      expect(blocks).toContain('list');
    } finally {
      unmount(root);
    }
  },
);

it.each([
  [PORT_TARGET.vueSfc, false],
  [PORT_TARGET.vueTsx, false],
  [PORT_TARGET.vueSfc, true],
  [PORT_TARGET.vueTsx, true],
])(
  'keeps required list data through a prop partition in %s (imported keys: %s)',
  async (target, importedKeys) => {
    const port = portSource(
      `vue-list-partition/${target}/${importedKeys}`,
      {
        'base.ts': `export const baseKeys = ['waitFor'] as const;`,
        'keys.ts': `import { baseKeys } from './base'; export const wrapperKeys = new Set([...baseKeys, 'enabled']);`,
        'index.tsx': `
        import * as React from 'react';
        import { FlatList, type FlatListProps } from 'react-native';
        ${importedKeys ? "import { wrapperKeys } from './keys';" : "const wrapperKeys = ['waitFor'];"}
        export function List(props: FlatListProps<string> & { waitFor?: string }) {
          const { waitFor, ...rest } = props;
          const listProps = {};
          const wrapperProps = {};
          for (const [key, value] of Object.entries(rest)) {
            if (${importedKeys ? 'wrapperKeys.has(key)' : 'wrapperKeys.includes(key)'}) wrapperProps[key] = value;
            else listProps[key] = value;
          }
          return <FlatList {...listProps} testID={String(wrapperProps.waitFor ?? waitFor ?? '')} />;
        }
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const { List } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    installRecordingFabric();
    const root = 91_685;
    const seen: string[] = [];
    try {
      mount(root, {
        render: () =>
          h(List, {
            data: ['row'],
            keyExtractor: (item: string) => {
              seen.push(item);
              return item;
            },
            renderItem: ({ item }: { item: string }) => h('text', {}, item),
          }),
      });
      await nextTick();
      expect(seen).toContain('row');
    } finally {
      unmount(root);
    }
  },
);

it('compiles an imported scroll props intersection without a rest binding', async () => {
  const port = portSource(
    'vue-refresh-typed-props',
    {
      'index.tsx': `
      import * as React from 'react';
      import { ScrollView, type ScrollViewProps as RNScrollViewProps } from 'react-native';
      type Props = RNScrollViewProps & { marker?: string; requiredLabel: string };
      export function Scroller(props: Props) {
        const { refreshControl } = props;
        return <ScrollView refreshControl={refreshControl ? React.cloneElement(refreshControl) : undefined} />;
      }
    `,
    },
    PORT_TARGET.vueSfc,
  );
  expect(port.entries.filter(entry => entry.status === 'refused')).toEqual([]);
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  const { Scroller } = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const root = 91_684;
  const live = createLiveTree(installRecordingFabric());
  try {
    mount(root, {
      render: () =>
        h(Scroller, {
          requiredLabel: 'label',
          testID: 'must-not-fall-through',
          refreshControl: h('refresh-control', { refreshing: false }),
        }),
    });
    await nextTick();
    expect(
      live.findLive(
        live.appRoot(),
        node => node.payload.testID === 'must-not-fall-through',
      ),
    ).toBeUndefined();
  } finally {
    unmount(root);
  }
});

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'renders a cloned refresh control inside the scroll host in %s',
  async target => {
    const port = portSource(`vue-refresh-delivery/${target}`, files, target);
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const { Scroller } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const blocks: unknown[] = [];
    const Refresh = defineComponent({
      props: ['block'],
      setup(props) {
        blocks.push(props.block);
        return () =>
          h('refresh-control', { testID: 'refresh', refreshing: false });
      },
    });
    const original = h(Refresh, { block: 'original' });
    const live = createLiveTree(installRecordingFabric());
    const root = 91_682;
    try {
      mount(root, { render: () => h(Scroller, { refreshControl: original }) });
      await nextTick();
      expect(blocks).toEqual(['gesture']);
      expect(original.props?.block).toBe('original');
      expect(
        live.findLive(
          live.appRoot(),
          node => node.payload.testID === 'refresh',
        ),
      ).toBeDefined();
    } finally {
      unmount(root);
    }
  },
);
