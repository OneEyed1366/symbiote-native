// Windowing and row-stamping helpers kept apart so `VirtualizedList` stays on lifecycle
import {
  FIRST_INDEX,
  LIST_ACTION_KIND,
  deriveWindow,
  planFromMetrics,
  type IListAction,
  type IListReducerInputs,
  type IListState,
} from '@symbiote-native/components';
import { dlog } from '@symbiote-native/engine';
import type { CellRegistry } from './cell-registry';
import { stampPlanRows, type IListRow, type IRowsParams } from './list-rows';

// Comparing the last two rendered windows would read settled forever and the list goes deaf
export function isListWindowSettled<ItemT>(
  listState: IListState<ItemT>,
  action: IListAction<ItemT>,
  inputs: IListReducerInputs<ItemT>,
): boolean {
  // A measurement rewrites the offset table the prediction reads
  if (action.kind === LIST_ACTION_KIND.measure) return false;
  const metrics = listState.metrics;
  // Mid-fill the window climbs one batch step per render, only a render advances it
  if (
    metrics.first !== metrics.target.first ||
    metrics.last !== metrics.target.last
  ) {
    return false;
  }
  const next = deriveWindow(listState, inputs, metrics.count, metrics).target;
  const isSettled =
    next.first === metrics.target.first && next.last === metrics.target.last;
  if (!isSettled) {
    dlog(
      `Angular VirtualizedList window moves [${metrics.first}, ${metrics.last}] -> ` +
        `[${next.first}, ${next.last}] at offset ${listState.scrollOffset}`,
    );
  }
  return isSettled;
}

type IStampListRowsInput<ItemT> = {
  listState: IListState<ItemT>;
  cells: CellRegistry<ItemT>;
  data: unknown;
  extraData: unknown;
  getItem: (data: unknown, index: number) => ItemT;
  keyExtractor?: (item: ItemT, index: number) => string;
  keyFor: (index: number) => string;
  stickyHeaderIndices?: number[];
  isHorizontal: boolean;
  hasSeparators: boolean;
  rendererFor: IRowsParams<ItemT>['rendererFor'];
};

export function stampListRows<ItemT>(
  input: IStampListRowsInput<ItemT>,
): IListRow<ItemT>[] {
  const { listState, cells } = input;
  const metrics = listState.metrics;
  cells.beginPass([
    input.data,
    input.extraData,
    input.getItem,
    input.keyExtractor,
  ]);
  if (metrics.count === FIRST_INDEX) {
    cells.clear();
    dlog(
      `Angular VirtualizedList empty (viewport=${listState.viewportLength})`,
    );
    return [];
  }
  const rows = stampPlanRows({
    windowPlan: planFromMetrics(
      metrics,
      input.keyFor,
      input.stickyHeaderIndices,
    ),
    cells,
    count: metrics.count,
    isHorizontal: input.isHorizontal,
    hasSeparators: input.hasSeparators,
    rendererFor: input.rendererFor,
  });
  cells.endPass();
  dlog(
    `Angular VirtualizedList window [${metrics.first}, ${metrics.last}] of ${metrics.count} ` +
      `(offset=${listState.scrollOffset}, viewport=${listState.viewportLength}, rows=${rows.length})`,
  );
  return rows;
}
