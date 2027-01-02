// Per-adapter because `item` is a Svelte `Snippet`, not an agnostic value
// Windowing state (`reduceList`, `buildListPlan`) is shared from `@symbiote-native/components`
// Mirrors React's `renderItem` and Vue's `#item` scoped slot
//
// Snippet props are Svelte's idiomatic render-prop mechanism (closest cousin to React's
// renderItem-as-a-prop, unlike Vue's scoped-slot form) — `item`/`separator`/`header`/`footer`/
// `empty` all follow the same shape View.svelte's `children: Snippet` already uses.
import type { Component, Snippet } from 'svelte';
import {
  ARIA_ALIAS_KEYS,
  type IStyleProp,
  type ISymbioteEvent,
  type ISymbioteNode,
  type IViewStyle,
} from '@symbiote-native/engine';
import {
  type IAccessibilityProps,
  type IAriaProps,
  type ICellRendererBaseProps,
  type IInnerViewRef,
  type ISeparatorProps,
  type ISeparators,
  type IViewabilityConfig,
  type IViewabilityConfigCallbackPair,
  type IViewableItemsChangedInfo,
  type IVirtualizedListHandle,
} from '@symbiote-native/components';
import type { ISvelteClassValue } from '../../class-value';

export type { IVirtualizedListHandle };

// What a `cellRenderer` snippet is handed, the item and its separator arrive as `children`
export type ICellRendererProps<ItemT> = ICellRendererBaseProps<ItemT> & {
  children: Snippet;
};

// What a `renderScrollComponent` snippet receives from `VirtualizedList`
export type IScrollComponentProps = Record<string, unknown> & {
  horizontal?: boolean;
  refreshControl?: Snippet | null;
  children: Snippet;
};

// What an `item` snippet and a `listItemComponent` are both handed
export type IListItemInfo<ItemT> = {
  item: ItemT;
  index: number;
  separators: ISeparators;
};

export type IVirtualizedListProps<ItemT> = IAccessibilityProps &
  IAriaProps & {
    data: unknown;
    getItem: (data: unknown, index: number) => ItemT;
    getItemCount: (data: unknown) => number;
    // The cell renderer, like React's `renderItem`. One of `item` and `listItemComponent` is
    // required, the component wins when both are given
    item?: Snippet<[IListItemInfo<ItemT>]>;
    // RN's `ListItemComponent`: a component taking `item`, `index` and `separators` as props
    listItemComponent?: Component<IListItemInfo<ItemT>>;
    separator?: Snippet<[ISeparatorProps<ItemT>]>;
    // Replaces the view around each cell, it must wire `onLayout` and `onFocus` itself
    cellRenderer?: Snippet<[ICellRendererProps<ItemT>]>;
    header?: Snippet;
    footer?: Snippet;
    empty?: Snippet;
    keyExtractor?: (item: ItemT, index: number) => string;
    getItemLayout?: (
      data: unknown,
      index: number,
    ) => { length: number; offset: number; index: number };
    horizontal?: boolean;
    inverted?: boolean;
    // Opaque marker prop kept for RN parity; reading it inside `$derived.by` re-runs the derived
    // Voided in the component when callers' closures read external state outside compiler tracking
    extraData?: unknown;
    onEndReached?: (info: { distanceFromEnd: number }) => void;
    onEndReachedThreshold?: number;
    onStartReached?: (info: { distanceFromStart: number }) => void;
    onStartReachedThreshold?: number;
    // Pull-to-refresh; when `onRefresh` is set, a `refresh-control` attaches to the scroll tag
    // `refreshing` defaults to `false` when nullish, mirroring RN
    onRefresh?: () => void;
    refreshing?: boolean | null;
    progressViewOffset?: number;
    // Explicit refresh control snippet, wins over the one generated from `onRefresh`
    refreshControl?: Snippet | null;
    // Custom scroll host snippet, receives reactive scroll props, `refreshControl`, and `children`
    renderScrollComponent?: Snippet<[IScrollComponentProps]>;
    onViewableItemsChanged?: (info: IViewableItemsChangedInfo<ItemT>) => void;
    viewabilityConfig?: IViewabilityConfig;
    viewabilityConfigCallbackPairs?: IViewabilityConfigCallbackPair<ItemT>[];
    onScrollToIndexFailed?: (info: {
      index: number;
      highestMeasuredFrameIndex: number;
      averageItemLength: number;
    }) => void;
    initialNumToRender?: number;
    initialScrollIndex?: number;
    maxToRenderPerBatch?: number;
    updateCellsBatchingPeriod?: number;
    windowSize?: number;
    // Mounts every cell from the top and paints no spacer, the window only grows toward the end
    disableVirtualization?: boolean;
    // Data indices that stick to the top
    // This component wraps each flagged windowed cell in a `sticky-header` tag itself
    stickyHeaderIndices?: number[];
    maintainVisibleContentPosition?: {
      minIndexForVisible: number;
      autoscrollToTopThreshold?: number;
    };
    onScroll?: (event: ISymbioteEvent) => void;
    onContentSizeChange?: (width: number, height: number) => void;
    onScrollBeginDrag?: (event: ISymbioteEvent) => void;
    onScrollEndDrag?: (event: ISymbioteEvent) => void;
    onMomentumScrollBegin?: (event: ISymbioteEvent) => void;
    onMomentumScrollEnd?: (event: ISymbioteEvent) => void;
    scrollEventThrottle?: number;
    keyboardShouldPersistTaps?: boolean | 'always' | 'never' | 'handled';
    keyboardDismissMode?: 'none' | 'on-drag' | 'interactive';
    removeClippedSubviews?: boolean;
    nestedScrollEnabled?: boolean;
    stickyHeaderHiddenOnScroll?: boolean;
    innerViewRef?: IInnerViewRef;
    style?: IStyleProp<IViewStyle>;
    contentContainerStyle?: IStyleProp<IViewStyle>;
    listHeaderComponentStyle?: IStyleProp<IViewStyle>;
    listFooterComponentStyle?: IStyleProp<IViewStyle>;
    class?: ISvelteClassValue;
  };

// Re-exported so consumers can type a `bind:this` target without reaching into
// @symbiote-native/components directly.
export type { ISeparators, ISeparatorProps, ISymbioteEvent, ISymbioteNode };

const ACCESSIBILITY_KEYS = [
  'testID',
  'nativeID',
  'accessible',
  'accessibilityLabel',
  'accessibilityHint',
  'accessibilityRole',
  'accessibilityState',
  'accessibilityValue',
  'accessibilityActions',
  'accessibilityLabelledBy',
  'importantForAccessibility',
  'accessibilityLiveRegion',
  'screenReaderFocusable',
  'accessibilityViewIsModal',
  'accessibilityElementsHidden',
  'accessibilityIgnoresInvertColors',
  'accessibilityLanguage',
  'accessibilityRespondsToUserInteraction',
  'accessibilityShowsLargeContentViewer',
  'accessibilityLargeContentTitle',
  'onAccessibilityAction',
  'onAccessibilityTap',
  'onMagicTap',
  'onAccessibilityEscape',
] as const satisfies readonly (keyof IAccessibilityProps)[];

// Named keys instead of a `...rest` spread: a custom-element host tag takes an object bag
// Aria keys go through RAW, the engine folds them once at the leaf (`foldAriaProps`)
// The pick is idempotent, so it can run again across a forwarding hop
export function pickAccessibilityProps<
  T extends IAccessibilityProps & IAriaProps,
>(props: T): IAccessibilityProps & IAriaProps {
  const picked: IAccessibilityProps & IAriaProps = {};
  for (const key of [...ACCESSIBILITY_KEYS, ...ARIA_ALIAS_KEYS]) {
    const value = props[key];
    // `Object.assign` keeps the correlated key/value types sound without an `as`
    if (value !== undefined) Object.assign(picked, { [key]: value });
  }
  return picked;
}
