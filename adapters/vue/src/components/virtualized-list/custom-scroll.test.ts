import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import { expect, it, vi } from 'vitest';
import {
  FlatList,
  mount,
  unmount,
  type IFlatListHandle,
} from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';

it('routes rows, refresh and imperative commands through a custom scroll component', async () => {
  const fabric = installRecordingFabric();
  const renderedRows = () => {
    const live = createLiveTree(fabric);
    return live.texts(live.appRoot());
  };
  const list = shallowRef<IFlatListHandle | null>(null);
  const scroll = vi.fn();
  const Wrapper = defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () =>
        h('scroll-view', { ...attrs, testID: 'custom' }, slots.default?.());
    },
  });
  const root = 91_905;
  try {
    mount(root, {
      render: () =>
        h(
          FlatList<string>,
          {
            data: ['row'],
            ref: list,
            onScroll: scroll,
            renderScrollComponent: (props: Record<string, unknown>) =>
              h(Wrapper, props),
            refreshControl: h('refresh-control', { refreshing: false }),
          },
          { item: ({ item }: { item: string }) => [h('text', {}, item)] },
        ),
    });
    await nextTick();
    const host = fabric.find(node => node.props.testID === 'custom');
    expect(host?.viewName).toBe('RCTScrollView');
    expect(renderedRows()).toEqual(['row']);
    expect(
      fabric.find(node => node.viewName === 'PullToRefreshView'),
    ).toBeDefined();
    list.value?.scrollToOffset({ offset: 42, animated: true });
    const command = fabric.commands.find(
      each => each.commandName === 'scrollTo',
    );
    expect(command?.handle).toBe(host?.handle);
    expect(command?.args).toEqual([0, 42, true]);
    fabric.fireEvent(Object(host?.instanceHandle), 'topScroll', {
      contentOffset: { x: 0, y: 42 },
    });
    expect(scroll).toHaveBeenCalledOnce();
  } finally {
    unmount(root);
  }
  expect(list.value).toBeNull();
});
