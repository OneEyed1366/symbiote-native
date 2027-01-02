import { Show, createSignal, splitProps } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
  type ILiveNode,
} from '@symbiote-native/test-utils';
import { STICKY_HEADER_Z_INDEX } from '@symbiote-native/components';
import { mount, unmount } from '../../render';
import '../../register';
import { FlatList } from '../flat-list';
import {
  VirtualizedList,
  type IScrollComponentProps,
  type IVirtualizedListHandle,
} from './index';

const ROOT_TAG = 941;
const SCROLL_VIEW = 'RCTScrollView';
const CONTENT_VIEW = 'RCTScrollContentView';
const REFRESH_CONTROL = 'PullToRefreshView';
const ITEM_HEIGHT = 50;
const LIST_STYLE = { flex: 1 };

type IItem = {
  id: string;
  label: string;
};

const ITEMS: IItem[] = [
  { id: 'a', label: 'alpha' },
  { id: 'b', label: 'beta' },
  { id: 'c', label: 'gamma' },
];

const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(() => {
  fabric.reset();
});
afterEach(() => unmount(ROOT_TAG));

function findByTestId(testID: string): ILiveNode | undefined {
  return live.findLive(live.appRoot(), node => node.props.testID === testID);
}

function findAllByViewName(viewName: string): ILiveNode[] {
  return live.findAllLive(live.appRoot(), node => node.viewName === viewName);
}

function GestureScroll(
  props: IScrollComponentProps & { wrapperTestID?: string },
) {
  const [local, rest] = splitProps(props, [
    'refreshControl',
    'children',
    'wrapperTestID',
  ]);
  return (
    <view testID={local.wrapperTestID ?? 'gesture-wrapper'}>
      <scroll-view {...rest} testID="gesture-scroll">
        {local.refreshControl}
        {local.children}
      </scroll-view>
    </view>
  );
}

function DirectScroll(props: IScrollComponentProps) {
  const [local, rest] = splitProps(props, [
    'refreshControl',
    'children',
    'horizontal',
  ]);
  return (
    <Show
      when={local.horizontal}
      fallback={
        <scroll-view {...rest} testID="direct-scroll">
          {local.refreshControl}
          {local.children}
        </scroll-view>
      }
    >
      <horizontal-scroll-view {...rest} testID="direct-scroll">
        {local.refreshControl}
        {local.children}
      </horizontal-scroll-view>
    </Show>
  );
}

describe('Solid VirtualizedList / FlatList renderScrollComponent and refreshControl', () => {
  it('mounts a wrapped custom scroll component with rows, header, footer, and imperative ref', async () => {
    let listHandle: IVirtualizedListHandle | undefined;
    const renderScroll = vi.fn((scrollProps: IScrollComponentProps) => (
      <GestureScroll {...scrollProps} />
    ));
    mount(ROOT_TAG, () => (
      <FlatList
        renderScrollComponent={renderScroll}
        ref={handle => {
          listHandle = handle;
        }}
        data={ITEMS}
        keyExtractor={item => item.id}
        getItemLayout={(_data, index) => ({
          length: ITEM_HEIGHT,
          offset: index * ITEM_HEIGHT,
          index,
        })}
        ListHeaderComponent={<view testID="header" />}
        ListFooterComponent={<view testID="footer" />}
        renderItem={info => <view testID={`row-${info().item.id}`} />}
        accessibilityLabel="items-list"
        style={LIST_STYLE}
        contentContainerStyle={{ paddingBottom: 12 }}
      />
    ));
    await tick();

    expect(renderScroll).toHaveBeenCalledTimes(1);
    expect(findByTestId('gesture-wrapper')).toBeDefined();
    const scroll = findByTestId('gesture-scroll');
    expect(scroll).toBeDefined();
    expect(scroll?.viewName).toBe(SCROLL_VIEW);
    expect(scroll?.props.accessibilityLabel).toBe('items-list');
    expect(scroll?.props.renderScrollComponent).toBeUndefined();
    expect(scroll?.props.refreshControl).toBeUndefined();

    const content = live.findLive(
      live.appRoot(),
      node => node.viewName === CONTENT_VIEW,
    );
    expect(content).toBeDefined();
    expect(content?.payload.paddingBottom).toBe(12);
    expect(findByTestId('header')).toBeDefined();
    expect(findByTestId('row-a')).toBeDefined();
    expect(findByTestId('row-b')).toBeDefined();
    expect(findByTestId('footer')).toBeDefined();

    fabric.commands.length = 0;
    listHandle?.scrollToOffset({ offset: 120, animated: false });
    expect(fabric.commands.length).toBeGreaterThan(0);
    expect(fabric.commands[0]?.handle).toBe(scroll?.handle);
    expect(fabric.commands[0]?.args).toEqual([0, 120, false]);
  });

  it('prefers explicit refreshControl over onRefresh-synthesized control and preserves reactivity', async () => {
    const [refreshing, setRefreshing] = createSignal(false);
    const explicitRefresh = vi.fn();
    const fallbackRefresh = vi.fn();

    mount(ROOT_TAG, () => (
      <FlatList
        data={ITEMS}
        keyExtractor={item => item.id}
        renderItem={info => <view testID={`row-${info().item.id}`} />}
        onRefresh={fallbackRefresh}
        refreshing={false}
        refreshControl={
          <refresh-control
            testID="explicit-refresh"
            refreshing={refreshing()}
            onRefresh={explicitRefresh}
          />
        }
        renderScrollComponent={scrollProps => (
          <GestureScroll {...scrollProps} />
        )}
      />
    ));
    await tick();

    const controls = findAllByViewName(REFRESH_CONTROL);
    expect(controls).toHaveLength(1);
    expect(controls[0]?.props.testID).toBe('explicit-refresh');
    expect(controls[0]?.props.refreshing).toBe(false);

    setRefreshing(true);
    await tick();

    const updatedControls = findAllByViewName(REFRESH_CONTROL);
    expect(updatedControls).toHaveLength(1);
    expect(updatedControls[0]?.handle).toBe(controls[0]?.handle);
    expect(updatedControls[0]?.props.refreshing).toBe(true);
  });

  it('falls back to onRefresh control when refreshControl is null', async () => {
    const onRefresh = vi.fn();

    mount(ROOT_TAG, () => (
      <FlatList
        data={ITEMS}
        keyExtractor={item => item.id}
        renderItem={info => <view testID={`row-${info().item.id}`} />}
        onRefresh={onRefresh}
        refreshing={true}
        progressViewOffset={24}
        refreshControl={null}
        renderScrollComponent={scrollProps => <DirectScroll {...scrollProps} />}
      />
    ));
    await tick();

    const controls = findAllByViewName(REFRESH_CONTROL);
    expect(controls).toHaveLength(1);
    expect(controls[0]?.props.refreshing).toBe(true);
    expect(controls[0]?.props.progressViewOffset).toBe(24);
  });

  it('supports explicit refreshControl on the default scroll path without renderScrollComponent', async () => {
    const explicitRefresh = vi.fn();

    mount(ROOT_TAG, () => (
      <FlatList
        data={ITEMS}
        keyExtractor={item => item.id}
        renderItem={info => <view testID={`row-${info().item.id}`} />}
        onRefresh={vi.fn()}
        refreshControl={
          <refresh-control
            testID="default-explicit-refresh"
            refreshing={true}
            onRefresh={explicitRefresh}
          />
        }
      />
    ));
    await tick();

    const controls = findAllByViewName(REFRESH_CONTROL);
    expect(controls).toHaveLength(1);
    expect(controls[0]?.props.testID).toBe('default-explicit-refresh');
    expect(controls[0]?.props.refreshing).toBe(true);
  });

  it('passes horizontal: true on axis flip and updates ref to the new scroll node', async () => {
    const [horizontal, setHorizontal] = createSignal(false);
    const seenHorizontal: (boolean | undefined)[] = [];
    let listHandle: IVirtualizedListHandle | undefined;

    mount(ROOT_TAG, () => (
      <FlatList
        ref={handle => {
          listHandle = handle;
        }}
        data={ITEMS}
        horizontal={horizontal()}
        keyExtractor={item => item.id}
        getItemLayout={(_data, index) => ({
          length: ITEM_HEIGHT,
          offset: index * ITEM_HEIGHT,
          index,
        })}
        renderItem={info => <view testID={`row-${info().item.id}`} />}
        renderScrollComponent={scrollProps => {
          seenHorizontal.push(scrollProps.horizontal);
          return <DirectScroll {...scrollProps} />;
        }}
      />
    ));
    await tick();

    const firstScroll = findByTestId('direct-scroll');
    expect(seenHorizontal).toEqual([undefined]);

    setHorizontal(true);
    await tick();

    const secondScroll = findByTestId('direct-scroll');
    expect(seenHorizontal).toEqual([undefined, true]);
    expect(secondScroll?.handle).not.toBe(firstScroll?.handle);
    expect(
      live.findLive(live.appRoot(), node => node.viewName === CONTENT_VIEW)
        ?.payload.width,
    ).toBe(ITEM_HEIGHT * ITEMS.length);

    fabric.commands.length = 0;
    listHandle?.scrollToOffset({ offset: 40, animated: false });
    expect(fabric.commands[0]?.handle).toBe(secondScroll?.handle);
    expect(fabric.commands[0]?.args).toEqual([40, 0, false]);
  });

  it('does not call renderScrollComponent for a nested list of the same orientation', async () => {
    const innerRenderScroll = vi.fn((scrollProps: IScrollComponentProps) => (
      <GestureScroll {...scrollProps} wrapperTestID="inner-wrapper" />
    ));

    mount(ROOT_TAG, () => (
      <VirtualizedList
        data={[0]}
        getItem={(_data, index) => index}
        getItemCount={() => 1}
        renderItem={() => (
          <VirtualizedList
            data={ITEMS}
            getItem={(data, index) =>
              Array.isArray(data) ? (data[index] ?? ITEMS[0]) : ITEMS[0]
            }
            getItemCount={() => ITEMS.length}
            renderItem={info => <view testID={`inner-${info().item.id}`} />}
            renderScrollComponent={innerRenderScroll}
            refreshControl={
              <refresh-control refreshing={false} onRefresh={vi.fn()} />
            }
          />
        )}
      />
    ));
    await tick();

    expect(innerRenderScroll).not.toHaveBeenCalled();
    expect(findByTestId('inner-wrapper')).toBeUndefined();
    expect(findByTestId('inner-a')).toBeDefined();
    expect(findAllByViewName(SCROLL_VIEW)).toHaveLength(1);
    expect(findAllByViewName(REFRESH_CONTROL)).toHaveLength(0);
  });

  it('keeps reactive prop updates on the same scroll node without remounting rows', async () => {
    const [label, setLabel] = createSignal('initial');
    const renderItemCalls = vi.fn();

    mount(ROOT_TAG, () => (
      <FlatList
        data={ITEMS}
        keyExtractor={item => item.id}
        accessibilityLabel={label()}
        renderItem={info => {
          renderItemCalls(info().item.id);
          return <view testID={`row-${info().item.id}`} />;
        }}
        renderScrollComponent={scrollProps => (
          <GestureScroll {...scrollProps} />
        )}
      />
    ));
    await tick();

    const scroll = findByTestId('gesture-scroll');
    const initialCalls = renderItemCalls.mock.calls.length;
    expect(scroll?.props.accessibilityLabel).toBe('initial');

    setLabel('updated');
    await tick();

    expect(findByTestId('gesture-scroll')?.handle).toBe(scroll?.handle);
    expect(findByTestId('gesture-scroll')?.props.accessibilityLabel).toBe(
      'updated',
    );
    expect(renderItemCalls.mock.calls.length).toBe(initialCalls);
  });

  it('preserves sticky header wrapping when using a custom scroll component', async () => {
    mount(ROOT_TAG, () => (
      <FlatList
        data={ITEMS}
        keyExtractor={item => item.id}
        stickyHeaderIndices={[0]}
        getItemLayout={(_data, index) => ({
          length: ITEM_HEIGHT,
          offset: index * ITEM_HEIGHT,
          index,
        })}
        renderItem={info => <view testID={`row-${info().item.id}`} />}
        renderScrollComponent={scrollProps => (
          <GestureScroll {...scrollProps} />
        )}
      />
    ));
    await tick();

    const stickyNode = live.findLive(
      live.appRoot(),
      node => node.payload.zIndex === STICKY_HEADER_Z_INDEX,
    );
    expect(stickyNode).toBeDefined();
  });
});
