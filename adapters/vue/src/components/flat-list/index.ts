// FlatList, the Vue convenience surface over VirtualizedList. Takes a plain `data` array and
// derives getItem/getItemCount; numColumns packs items into rows (a horizontal sub-View), so the
// virtualized stream is rows, not items. All windowing/viewability/batching/imperative scrolling
// are inherited from VirtualizedList; the data shaping and row/viewability/separator transforms
// are shared from @symbiote-native/components.
//
// Typed-emits generic component: a GENERIC setup function so events emit with ItemT-typed
// payloads. For that to infer at the call site, the generic INPUTS must be typed `props`, not
// $attrs - so they are declared in the runtime `props` array; the passthrough tail rides through
// $attrs onto the inner VirtualizedList. The inner list still GATES RefreshControl + viewability
// on callback presence, so each emit bridge is wired ONLY when the consumer actually listens.

import {
  defineComponent,
  getCurrentInstance,
  h,
  shallowRef,
  type Component,
  type FunctionalComponent,
  type VNode,
} from '@vue/runtime-core';
import {
  SINGLE_COLUMN,
  arrayLikeLength,
  chunkIntoRows,
  expandRowViewability,
  firstItemOfRow,
  lastItemOfRow,
  removeClippedSubviewsOrDefault,
  routeScrollHandle,
  rowKeyExtractor,
  type IRow,
  type ISeparatorProps,
  type ISeparators,
  type IViewabilityConfigCallbackPair,
  type IViewableItemsChangedInfo,
  type IVirtualizedListHandle,
} from '@symbiote-native/components';
import {
  Platform,
  dlog,
  resolveClassName,
  type IStyleProp,
  type IViewStyle,
} from '@symbiote-native/engine';
import {
  VirtualizedList,
  type IVirtualizedListProps,
} from '../virtualized-list';
import { emitBridges } from '../virtualized-list/narrow-props';
import { renderCellContent } from '../virtualized-list/list-elements';
import { normalizeVueAttrs } from '../../utils/normalize-attrs';
import type { ICtx } from '../../utils/component-helpers';

// VirtualizedList's generic construct signature can't be resolved by h()'s overloads, so drive
// it through a loose functional-component handle (the ItemT surface is proven at the typed
// FlatList boundary above).
const VirtualizedListHost = VirtualizedList as unknown as FunctionalComponent<
  Record<string, unknown>
>;

// FlatList's imperative handle is exactly VirtualizedList's.
export type IFlatListHandle = IVirtualizedListHandle;

export type IFlatListProps<ItemT> = Pick<
  IVirtualizedListProps<ItemT>,
  'renderScrollComponent' | 'refreshControl'
> & {
  data: readonly ItemT[];
  // The cell renderer + separator are Vue scoped slots (#item / #separator / #header / #footer /
  // #empty), typed by IFlatListSlots - not renderItem / ItemSeparatorComponent props.
  keyExtractor?: (item: ItemT, index: number) => string;
  // RN's `ListItemComponent`, a component that draws a cell instead of the `#item` slot
  listItemComponent?: Component;
  numColumns?: number;
  // A bare string is a class name, resolved through the shared style registry; a style
  // object/array flows through unchanged.
  columnWrapperStyle?: IStyleProp<IViewStyle> | string;
  viewabilityConfigCallbackPairs?: IViewabilityConfigCallbackPair<ItemT>[];
  // Plus every VirtualizedList passthrough prop (horizontal, inverted, getItemLayout, style, raw
  // scroll events, …), forwarded through $attrs onto the inner list. See IVirtualizedListProps.
  [key: string]: unknown;
};

// In multi-column mode #item is invoked per cell inside a packed row.
export type IFlatListSlots<ItemT> = {
  item: (info: {
    item: ItemT;
    index: number;
    separators: ISeparators;
  }) => VNode[] | VNode;
  separator?: (props: ISeparatorProps<ItemT>) => VNode[] | VNode;
  header?: () => VNode[] | VNode;
  footer?: () => VNode[] | VNode;
  empty?: () => VNode[] | VNode;
};

export type IFlatListEmits<ItemT> = {
  viewableItemsChanged: (info: IViewableItemsChangedInfo<ItemT>) => void;
  endReached: (info: { distanceFromEnd: number }) => void;
  startReached: (info: { distanceFromStart: number }) => void;
  refresh: () => void;
  scrollToIndexFailed: (info: {
    index: number;
    highestMeasuredFrameIndex: number;
    averageItemLength: number;
  }) => void;
};

// Listed for the runtime `props` declaration (keyof can't derive it: the index signature widens
// keyof to `string`).
const PROP_KEYS = [
  'data',
  'keyExtractor',
  'listItemComponent',
  'numColumns',
  'columnWrapperStyle',
  'viewabilityConfigCallbackPairs',
];

const EMIT_KEYS = [
  'viewableItemsChanged',
  'endReached',
  'startReached',
  'refresh',
  'scrollToIndexFailed',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isVirtualizedListHandle(
  value: unknown,
): value is IVirtualizedListHandle {
  return isRecord(value) && typeof value.scrollToOffset === 'function';
}

// A bare string is a registered class name, an object or array is a style, anything else is none
function wrapperStyleOf(
  style: IFlatListProps<unknown>['columnWrapperStyle'],
): IStyleProp<IViewStyle> | undefined {
  if (typeof style === 'string') return resolveClassName(style);
  return isRecord(style) || Array.isArray(style) ? style : undefined;
}

// The handle FlatList exposes delegates to the inner VirtualizedList's handle (Vue resolves a
// parent ref to the exposed object, so the wrapper must re-expose rather than forward the ref).
function buildDelegateHandle(
  getInner: () => IVirtualizedListHandle | null,
): IFlatListHandle {
  return {
    scrollToOffset: params => getInner()?.scrollToOffset(params),
    scrollToIndex: params => getInner()?.scrollToIndex(params),
    scrollToItem: params => getInner()?.scrollToItem(params),
    scrollToEnd: params => getInner()?.scrollToEnd(params),
    ...routeScrollHandle(getInner),
  };
}

export const FlatList = defineComponent(
  <ItemT>(
    props: IFlatListProps<ItemT>,
    {
      attrs,
      expose,
      emit,
      slots,
    }: ICtx<IFlatListEmits<ItemT>, IFlatListSlots<ItemT>>,
  ) => {
    const inner = shallowRef<IVirtualizedListHandle | null>(null);
    const setInner = (instance: unknown): void => {
      inner.value = isVirtualizedListHandle(instance) ? instance : null;
    };
    expose(buildDelegateHandle(() => inner.value));

    // Declared emits are stripped from $attrs, so read the listener off the instance's own vnode
    // props instead, gating each bridge to when the consumer actually listens.
    const instance = getCurrentInstance();
    const listens = (onName: string): boolean => {
      const vnodeProps = instance?.vnode.props;
      return vnodeProps != null && typeof vnodeProps[onName] === 'function';
    };

    return () => {
      const numColumns =
        typeof props.numColumns === 'number' ? props.numColumns : SINGLE_COLUMN;
      dlog(
        `Vue FlatList over ${arrayLikeLength(props.data)} items, ${numColumns} column(s)`,
      );
      // Both column modes forward the same scroll props and only emit events with listeners
      const normalizedAttrs = normalizeVueAttrs(attrs);
      const forwarded = {
        ...normalizedAttrs,
        ref: setInner,
        removeClippedSubviews: removeClippedSubviewsOrDefault(
          normalizedAttrs.removeClippedSubviews,
          Platform.OS,
        ),
        ...emitBridges<ItemT>({ emit, listens }),
      };
      const {
        data,
        keyExtractor,
        listItemComponent,
        viewabilityConfigCallbackPairs: viewabilityPairs,
      } = props;
      const chromeSlots = {
        header: slots.header,
        footer: slots.footer,
        empty: slots.empty,
      };
      if (numColumns <= SINGLE_COLUMN) {
        return h(
          VirtualizedListHost,
          {
            ...forwarded,
            data,
            getItem: (_source: unknown, index: number): unknown => data[index],
            getItemCount: (): number => arrayLikeLength(data),
            keyExtractor,
            listItemComponent,
            viewabilityConfigCallbackPairs: viewabilityPairs,
          },
          { ...chromeSlots, item: slots.item, separator: slots.separator },
        );
      }

      // Multi-column: the virtualized stream is rows. Each cell renders its items side by side
      // in a flex-row View so windowing accounts for whole rows.
      const rowItemSlot = (info: {
        item: IRow<ItemT>;
        index: number;
        separators: ISeparators;
      }): VNode[] => {
        const cells = info.item.items.map((item, column) => {
          const index = info.item.startIndex + column;
          const key = keyExtractor ? keyExtractor(item, index) : String(index);
          // A divider sits between rows, so every column shares the row's separators
          return h(
            'view',
            { key, style: { flex: 1 } },
            renderCellContent(
              { renderItem: slots.item, listItemComponent },
              { item, index, separators: info.separators },
            ) ?? [],
          );
        });
        const style: IStyleProp<IViewStyle> = [
          { flexDirection: 'row' },
          wrapperStyleOf(props.columnWrapperStyle),
        ];
        return [h('view', { style }, cells)];
      };

      // The divider between rows shows real items (last of the row above, first of the row below),
      // so the user's #separator slot, typed on ItemT, sees items rather than the IRow wrapper.
      const rowSeparatorSlot =
        slots.separator === undefined
          ? undefined
          : (rowProps: ISeparatorProps<IRow<ItemT>>): VNode[] | VNode =>
              slots.separator!({
                ...rowProps,
                leadingItem: lastItemOfRow(rowProps.leadingItem),
                trailingItem: firstItemOfRow(rowProps.trailingItem),
              });

      const rows = chunkIntoRows(data, numColumns);
      const expand = (info: IViewableItemsChangedInfo<IRow<ItemT>>) =>
        expandRowViewability(info, keyExtractor);
      const rowSlots = {
        ...chromeSlots,
        item: rowItemSlot,
        separator: rowSeparatorSlot,
      };
      const rowProps = {
        ...forwarded,
        data: rows,
        getItem: (_source: unknown, index: number): IRow<ItemT> => rows[index],
        getItemCount: (): number => rows.length,
        keyExtractor: (row: IRow<ItemT>): string =>
          rowKeyExtractor(row, keyExtractor),
        onViewableItemsChanged: forwarded.onViewableItemsChanged
          ? (info: IViewableItemsChangedInfo<IRow<ItemT>>) =>
              emit('viewableItemsChanged', expand(info))
          : undefined,
        viewabilityConfigCallbackPairs: viewabilityPairs?.map(pair => ({
          viewabilityConfig: pair.viewabilityConfig,
          onViewableItemsChanged: (
            info: IViewableItemsChangedInfo<IRow<ItemT>>,
          ) => pair.onViewableItemsChanged?.(expand(info)),
        })),
      };
      return h(VirtualizedListHost, rowProps, rowSlots);
    };
  },
  {
    name: 'FlatList',
    inheritAttrs: false,
    props: PROP_KEYS,
    emits: EMIT_KEYS,
  } as unknown as undefined,
);
