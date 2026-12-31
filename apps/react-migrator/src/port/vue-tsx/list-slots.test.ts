import { h, nextTick, type Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it.each([PORT_TARGET.vueTsx, PORT_TARGET.vueSfc])(
  'passes row and header slots through a list wrapper with its own scroll host in %s',
  async target => {
    const port = portSource(
      `list-slots/${target}`,
      {
        'index.tsx': `
      import { FlatList as Base, ScrollView, type FlatListProps } from 'react-native';
      export const List = ((props) => {
        const { data, ...rest } = props;
        const listProps: Record<string, unknown> = {};
        const scrollProps: Record<string, unknown> = {};
        for (const [name, value] of Object.entries(rest)) {
          if (name === 'testID') scrollProps[name] = value;
          else listProps[name] = value;
        }
        return <Base data={data} {...listProps} renderScrollComponent={scroll => <ScrollView {...scroll} {...scrollProps} />} />;
      }) as (props: FlatListProps<string>) => React.ReactElement;`,
      },
      target,
    );
    expect(statusOf(port, 'List')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const { List }: { List: Component } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const live = createLiveTree(installRecordingFabric());
    const root = 91_140;
    try {
      mount(root, {
        render: () =>
          h(
            List,
            { data: ['one'], testID: 'custom' },
            {
              item: ({ item }: { item: string }) => h('text', {}, item),
              header: () => h('text', {}, 'title'),
            },
          ),
      });
      await nextTick();
      expect(
        live.findLive(live.appRoot(), node => node.payload.testID === 'custom'),
      ).toBeDefined();
      expect(live.texts(live.appRoot())).toEqual(['title', 'one']);
    } finally {
      unmount(root);
    }
  },
);
