// The list props with every default applied, read as one object by the component's derived state

import type { Snippet } from 'svelte';
import {
  DEFAULT_INITIAL_NUM_TO_RENDER,
  DEFAULT_MAX_TO_RENDER_PER_BATCH,
  DEFAULT_UPDATE_CELLS_BATCHING_PERIOD,
  DEFAULT_WINDOW_SIZE,
  ITEM_RENDERER,
  buildListScrollProps,
  pickItemRenderer,
  type IListHandlers,
} from '@symbiote-native/components';
import { pickAttachmentProps } from '../../runes/attachments';
import type {
  IScrollComponentProps,
  IVirtualizedListProps,
} from './virtualized-list-props';

// RN's `_renderElement`: the component wins over the `item` snippet, a cell with neither throws
export function itemComponentOf<ItemT>(
  props: Pick<IVirtualizedListProps<ItemT>, 'item' | 'listItemComponent'>,
) {
  const kind = pickItemRenderer({
    hasRenderItem: props.item !== undefined,
    hasComponent: props.listItemComponent !== undefined,
  });
  return kind === ITEM_RENDERER.component ? props.listItemComponent : undefined;
}

export function resolveListProps<ItemT>(props: IVirtualizedListProps<ItemT>) {
  return {
    data: props.data,
    getItem: props.getItem,
    getItemCount: props.getItemCount,
    keyExtractor: props.keyExtractor,
    getItemLayout: props.getItemLayout,
    horizontal: props.horizontal === true,
    inverted: props.inverted === true,
    onEndReached: props.onEndReached,
    onEndReachedThreshold: props.onEndReachedThreshold,
    onStartReached: props.onStartReached,
    onStartReachedThreshold: props.onStartReachedThreshold,
    onRefresh: props.onRefresh,
    refreshing: props.refreshing,
    progressViewOffset: props.progressViewOffset,
    onViewableItemsChanged: props.onViewableItemsChanged,
    viewabilityConfig: props.viewabilityConfig,
    viewabilityConfigCallbackPairs: props.viewabilityConfigCallbackPairs,
    onScrollToIndexFailed: props.onScrollToIndexFailed,
    initialNumToRender:
      props.initialNumToRender ?? DEFAULT_INITIAL_NUM_TO_RENDER,
    initialScrollIndex: props.initialScrollIndex,
    maxToRenderPerBatch:
      props.maxToRenderPerBatch ?? DEFAULT_MAX_TO_RENDER_PER_BATCH,
    updateCellsBatchingPeriod:
      props.updateCellsBatchingPeriod ?? DEFAULT_UPDATE_CELLS_BATCHING_PERIOD,
    windowSize: props.windowSize ?? DEFAULT_WINDOW_SIZE,
    disableVirtualization: props.disableVirtualization,
    stickyHeaderIndices: props.stickyHeaderIndices,
    maintainVisibleContentPosition: props.maintainVisibleContentPosition,
    userOnScroll: props.onScroll,
    onContentSizeChange: props.onContentSizeChange,
    onScrollBeginDrag: props.onScrollBeginDrag,
    onScrollEndDrag: props.onScrollEndDrag,
    onMomentumScrollBegin: props.onMomentumScrollBegin,
    onMomentumScrollEnd: props.onMomentumScrollEnd,
    scrollEventThrottle: props.scrollEventThrottle,
    keyboardShouldPersistTaps: props.keyboardShouldPersistTaps,
    keyboardDismissMode: props.keyboardDismissMode,
    removeClippedSubviews: props.removeClippedSubviews,
    nestedScrollEnabled: props.nestedScrollEnabled,
    stickyHeaderHiddenOnScroll: props.stickyHeaderHiddenOnScroll,
    innerViewRef: props.innerViewRef,
    style: props.style,
    contentContainerStyle: props.contentContainerStyle,
    listHeaderComponentStyle: props.listHeaderComponentStyle,
    listFooterComponentStyle: props.listFooterComponentStyle,
    class: props.class,
  };
}

type IResolvedListProps = ReturnType<typeof resolveListProps>;

// The RefreshControl's props, absent while the list has no `onRefresh`
export function refreshControlPropsOf(
  narrowed: Pick<
    IResolvedListProps,
    'onRefresh' | 'refreshing' | 'progressViewOffset'
  >,
) {
  if (narrowed.onRefresh === undefined) return undefined;
  return {
    refreshing: narrowed.refreshing ?? false,
    onRefresh: narrowed.onRefresh,
    progressViewOffset: narrowed.progressViewOffset,
  };
}

export function buildOuterBag(
  narrowed: IResolvedListProps,
  handlers: IListHandlers,
  options: {
    total: number;
    hasHeader: boolean;
    commandedOffset: { x: number; y: number } | undefined;
    accessibility: Record<string, unknown>;
  },
): Record<string, unknown> {
  return buildListScrollProps(
    {
      ...narrowed,
      total: options.total,
      hasHeader: options.hasHeader,
      commandedOffset: options.commandedOffset,
      onScroll: handlers.onScroll,
      onScrollBeginDrag: handlers.onScrollBeginDrag,
      onScrollEndDrag: handlers.onScrollEndDrag,
      onMomentumScrollBegin: handlers.onMomentumScrollBegin,
      onMomentumScrollEnd: handlers.onMomentumScrollEnd,
      onContentSizeChange: handlers.onContentSizeChange,
      onLayout: handlers.onViewportLayout,
    },
    { ...options.accessibility, class: narrowed.class },
  );
}

type IScrollComponentArgs = {
  outerBag: Record<string, unknown>;
  horizontal: boolean;
  explicitRefresh: Snippet | null | undefined;
  hasGeneratedRefresh: boolean;
  generatedRefresh: Snippet;
  children: Snippet;
  captureKey: symbol;
  captureHost: (node: unknown) => (() => void) | void;
  sourceProps: object;
};

export function buildScrollComponentProps(
  args: IScrollComponentArgs,
): IScrollComponentProps {
  const refreshControl =
    args.explicitRefresh ??
    (args.hasGeneratedRefresh ? args.generatedRefresh : undefined);
  return {
    ...args.outerBag,
    ...(args.horizontal ? { horizontal: true } : {}),
    ...(refreshControl === undefined ? {} : { refreshControl }),
    children: args.children,
    [args.captureKey]: args.captureHost,
    ...pickAttachmentProps(args.sourceProps),
  };
}
