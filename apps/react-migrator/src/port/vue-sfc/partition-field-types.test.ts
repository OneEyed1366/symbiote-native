import { defineComponent, h, nextTick } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'preserves source prop types for refresh and callbacks in %s',
  async target => {
    const port = portSource(
      `vue-partition-field-types/${target}`,
      {
        'types.ts': `
        export type GestureInfo = { tag: number };
        export type Extra = { waitFor?: string; onGestureUpdate?: (info: GestureInfo) => void };
      `,
        'keys.ts': `export const wrapperKeys = ['waitFor'];`,
        'index.tsx': `
        import * as React from 'react';
        import { FlatList, type FlatListProps as RNFlatListProps } from 'react-native';
        import type { Extra } from './types';
        import { wrapperKeys } from './keys';
        export const TypedList = <ItemT,>(props: Omit<RNFlatListProps<ItemT>, 'renderScrollComponent'> & Extra) => {
          const { waitFor, refreshControl, onGestureUpdate, ...rest } = props;
          onGestureUpdate?.({ tag: 1 });
          const listProps: Record<string, unknown> = {};
          const wrapperProps: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(rest)) {
            if (wrapperKeys.includes(key)) wrapperProps[key] = value;
            else listProps[key] = value;
          }
          return <FlatList {...listProps} testID={String(wrapperProps.waitFor ?? waitFor ?? '')} refreshControl={refreshControl ? React.cloneElement(refreshControl) : undefined} />;
        };
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);

    const { TypedList } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const blocks: unknown[] = [];
    const Refresh = defineComponent({
      props: ['block'],
      setup(props) {
        blocks.push(props.block);
        return () =>
          h('refresh-control', { testID: 'typed-refresh', refreshing: false });
      },
    });
    const original = h(Refresh, { block: 'original' });
    const seen: string[] = [];
    const tags: number[] = [];
    const live = createLiveTree(installRecordingFabric());
    const root = 91_701;
    try {
      mount(root, {
        render: () =>
          h(TypedList, {
            data: ['r1'],
            keyExtractor: (item: string) => {
              seen.push(item);
              return item;
            },
            onGestureUpdate: (info: { tag: number }) => {
              tags.push(info.tag);
            },
            refreshControl: original,
          }),
      });
      await nextTick();
      expect(tags).toContain(1);
      expect(seen).toContain('r1');
      expect(original.props?.block).toBe('original');
      expect(
        live.findLive(
          live.appRoot(),
          node => node.payload.testID === 'typed-refresh',
        ),
      ).toBeDefined();
    } finally {
      unmount(root);
    }
  },
);
