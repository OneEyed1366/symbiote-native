// Angular lifecycle half of VirtualizedList, the windowing engine is shared with React and Vue
// The bound surface is in ./list-inputs.ts, cells in ./cell-registry.ts, effects in
// ./list-effects.ts, styles in ./list-styles.ts and the authoring templates in ./directives.ts

import {
  CUSTOM_ELEMENTS_SCHEMA,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  TemplateRef,
  ViewChild,
  ViewContainerRef,
  forwardRef,
  inject,
  type AfterViewChecked,
  type DoCheck,
  type OnDestroy,
} from '@angular/core';
import {
  EMPTY_OFFSET,
  LIST_ACTION_KIND,
  LIST_SEGMENT_KIND,
  buildScrollViewHandle,
  buildViewabilityPairs,
  createInitialListState,
  createListNesting,
  listEffectSignature,
  listHasMore,
  reduceList,
  resolveItemKey,
  type IListAction,
  type IListNesting,
  type IListReducerInputs,
  type IListScope,
  type IListState,
  type IScrollViewHandle,
  type IViewableItemsChangedInfo,
} from '@symbiote-native/components';
import {
  dlog,
  isSymbioteEvent,
  isSymbioteNode,
  type ISymbioteEvent,
  type ISymbioteNode,
  type IViewStyle,
} from '@symbiote-native/engine';
import { countAngular } from '../../diagnostics';
import { DescriptorOutlet } from '../../descriptor-to-angular';
import {
  anchorHostStyle,
  SymbioteHostPropsDirective,
  SymbioteStyleInputDirective,
  ViewHost,
} from '../../primitives';
import { CellRegistry } from './cell-registry';
import { buildCellRendererContext } from './cell-renderer-context';
import { CustomScrollController } from './custom-scroll';
import { VListOutletDirective } from './directives';
import { ListEffectRunner } from './list-effects';
import { VirtualizedListBagsBase } from './list-bags';
import type { IVirtualizedListInputs } from './list-props';
import { injectVirtualizedListScope, ListScopeProvider } from './nested-scope';
import type { IListRow } from './list-rows';
import { resolveListStyles } from './list-styles';
import { VIRTUALIZED_LIST_TEMPLATE } from './list-template';
import { isListWindowSettled, stampListRows } from './list-view-helpers';

// Re-exported so flat-list and section-list keep importing them from '../virtualized-list'
export type {
  ICellLayout,
  ISeparators,
  ISeparatorProps,
  IViewToken,
  IViewableItemsChangedInfo,
  IViewabilityConfig,
  IViewabilityConfigCallbackPair,
  IVirtualizedListHandle,
} from '@symbiote-native/components';
export {
  VListCellDirective,
  VListEmptyDirective,
  VListFooterDirective,
  VListHeaderDirective,
  VListItemDirective,
  VListOutletDirective,
  VListSeparatorDirective,
} from './directives';
export type {
  IVListCellContext,
  IVListItemContext,
  IVListSeparatorContext,
} from './directives';

export type {
  IRenderScrollComponent,
  IScrollComponentDescriptor,
  IVirtualizedListInputs,
  IVirtualizedListProps,
} from './list-props';

@Component({
  selector: 'VirtualizedList',
  standalone: true,
  hostDirectives: [
    { directive: SymbioteStyleInputDirective, inputs: ['style'] },
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [
    DescriptorOutlet,
    SymbioteHostPropsDirective,
    VListOutletDirective,
    ViewHost,
  ],
  providers: [
    {
      provide: ListScopeProvider,
      useExisting: forwardRef(() => VirtualizedList),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: VIRTUALIZED_LIST_TEMPLATE,
})
export class VirtualizedList<ItemT = unknown>
  extends VirtualizedListBagsBase<ItemT>
  implements
    IVirtualizedListInputs<ItemT>,
    ListScopeProvider,
    DoCheck,
    AfterViewChecked,
    OnDestroy
{
  // A template ref on a bare intrinsic hands back the host node directly
  @ViewChild('scrollHost', { read: ElementRef })
  private scrollHostRef?: ElementRef<unknown>;

  @ViewChild('customScrollAnchor', { read: ViewContainerRef })
  private customScrollAnchor?: ViewContainerRef;

  @ViewChild('customScrollBody', { read: TemplateRef })
  private customScrollBody?: TemplateRef<unknown>;

  private readonly customScroll = new CustomScrollController();

  // The template holding a cell's item and separator, sits at the root so it resolves up front
  @ViewChild('cellBody', { static: true })
  private cellBody?: TemplateRef<unknown>;

  protected get scrollNode(): ISymbioteNode | null {
    if (this.customScroll.active) return this.customScroll.node;
    const node = this.scrollHostRef?.nativeElement;
    return isSymbioteNode(node) ? node : null;
  }

  protected readonly scrollHandle: IScrollViewHandle = buildScrollViewHandle(
    () => this.scrollNode,
  );

  // The template tells a spacer row from a cell row by this, a bare literal would repeat per host
  protected readonly spacerKind = LIST_SEGMENT_KIND.spacer;

  // Template-bound view state, assembled by `recomputeView` in `ngDoCheck`
  itemCount = EMPTY_OFFSET;
  // The plan's spacers and cells in document order
  rows: IListRow<ItemT>[] = [];
  cellStyle: IViewStyle | undefined = undefined;
  headerStyle: IViewStyle | undefined = undefined;
  footerStyle: IViewStyle | undefined = undefined;

  // `renderVersion` bumps on every transition that changes render state, for the recompute dedup
  private readonly listState: IListState<ItemT> =
    createInitialListState<ItemT>();
  private renderVersion = EMPTY_OFFSET;

  private readonly cells = new CellRegistry<ItemT>({
    itemAt: index => this.getItem(this.data, index),
    itemCount: () => this.listState.metrics.count,
    isHorizontal: () => this.isHorizontal,
    markForCheck: () => this.cdr.markForCheck(),
    measured: (index, length, offset) =>
      this.dispatch({ kind: LIST_ACTION_KIND.measure, index, length, offset }),
  });

  private readonly effects = new ListEffectRunner<ItemT>({
    scrollToPixel: (offset, animated) => this.scrollToPixel(offset, animated),
    dispatch: action => this.dispatch(action),
    endReached: this.endReached,
    startReached: this.startReached,
    scrollToIndexFailed: this.scrollToIndexFailed,
  });

  private lastEffectSignature = '';
  // Without this dedup a rebuilt cell context reschedules another tick and the list free-runs
  private lastRecompute: unknown[] | undefined = undefined;

  private readonly cdr = inject(ChangeDetectorRef);
  // This component's own host, the anchor that `class="..."` at the use site resolves onto
  private readonly elementRef = inject(ElementRef);

  protected readonly keyFor = (index: number): string => {
    const item = this.getItem(this.data, index);
    return resolveItemKey(item, index, this.keyExtractor);
  };

  private readonly parentScope = injectVirtualizedListScope();
  private nestingMemo: IListNesting<ItemT> | undefined = undefined;

  // Built on first use, the inputs that pick its axis are set only after construction
  protected get nesting(): IListNesting<ItemT> {
    this.nestingMemo ??= createListNesting<ItemT>({
      parent: this.parentScope,
      horizontal: this.isHorizontal,
      getState: () => this.listState,
      dispatch: action => this.dispatch(action),
      getContainerNode: () => this.scrollNode,
      getHasMore: () => listHasMore(this.listState),
      keyFor: this.keyFor,
      handlers: () => this.listHandlers,
    });
    return this.nestingMemo;
  }

  // The scope the lists in this list's cells inject
  get listScope(): IListScope {
    return this.nesting.scope;
  }

  // Edge and viewability listeners map to `.observed`, so the reducer emits only if listened to
  private buildInputs(): IListReducerInputs<ItemT> {
    return {
      data: this.data,
      getItem: this.getItem,
      getItemCount: this.getItemCount,
      keyExtractor: this.keyExtractor,
      getItemLayout: this.getItemLayout,
      horizontal: this.isHorizontal,
      windowSize: this.windowSizeValue,
      disableVirtualization: this.disableVirtualization,
      initialNumToRender: this.initialNumToRenderValue,
      maxToRenderPerBatch: this.maxToRenderPerBatchValue,
      updateCellsBatchingPeriod: this.updateCellsBatchingPeriodValue,
      onEndReachedThreshold: this.onEndReachedThreshold,
      onStartReachedThreshold: this.onStartReachedThreshold,
      onEndReachedActive: this.endReached.observed,
      onStartReachedActive: this.startReached.observed,
      viewabilityPairs: buildViewabilityPairs(
        this.viewableItemsChanged.observed
          ? (info: IViewableItemsChangedInfo<ItemT>): void =>
              this.viewableItemsChanged.emit(info)
          : undefined,
        this.viewabilityConfig,
        this.viewabilityConfigCallbackPairs,
      ),
      maintainVisibleContentPosition: this.maintainVisibleContentPosition,
      initialScrollIndex: this.initialScrollIndex,
      findFirstChildWithMore: (first, last) =>
        this.nesting.findFirstChildWithMore(first, last),
    };
  }

  // Native callbacks fire outside Angular's bindings, so a changed state must mark the view dirty
  protected dispatch(action: IListAction<ItemT>): void {
    const inputs = this.buildInputs();
    const result = reduceList(this.listState, action, inputs);
    this.effects.run(result.effects, inputs);
    if (!result.changed) return;
    this.renderVersion += 1;
    if (isListWindowSettled(this.listState, action, inputs)) return;
    countAngular('listMarks');
    this.cdr.markForCheck();
  }

  // Runs before the bindings are read, a later hook would trip the changed-after-checked guard
  ngDoCheck(): void {
    countAngular('listChecks');
    const recomputeInputs: unknown[] = [
      this.data,
      this.extraData,
      this.getItemLayout,
      this.keyExtractor,
      this.isHorizontal,
      this.isInverted,
      this.windowSizeValue,
      this.disableVirtualization,
      this.initialNumToRenderValue,
      this.maxToRenderPerBatchValue,
      this.stickyHeaderIndices,
      this.maintainVisibleContentPosition,
      this.style,
      // Arrives through `addClass` and `removeClass`, never as an input
      anchorHostStyle(this.elementRef),
      this.contentContainerStyle,
      this.listHeaderComponentStyle,
      this.listFooterComponentStyle,
      this.renderVersion,
      this.headerDir !== undefined,
      this.footerDir !== undefined,
      this.emptyDir !== undefined,
      this.separatorTemplate !== undefined,
      this.cellRendererTpl,
    ];
    const previous = this.lastRecompute;
    this.lastRecompute = recomputeInputs;
    if (
      previous !== undefined &&
      previous.length === recomputeInputs.length &&
      previous.every((value, index) => value === recomputeInputs[index])
    ) {
      return;
    }
    countAngular('listRecomputes');
    reduceList(
      this.listState,
      { kind: LIST_ACTION_KIND.refreshMetrics },
      this.buildInputs(),
    );
    this.recomputeView();
  }

  ngAfterViewChecked(): void {
    const renderer = this.renderScrollComponent;
    if (this.nesting.isNested || renderer === undefined) {
      this.customScroll.dispose();
    } else {
      const baseProps = {
        ...this.scrollViewBag(),
        horizontal: this.isHorizontal,
      };
      this.customScroll.sync(
        this.customScrollAnchor,
        this.customScrollBody,
        renderer(baseProps),
        baseProps,
      );
    }
    const signature = listEffectSignature(this.listState);
    if (signature === this.lastEffectSignature) return;
    this.lastEffectSignature = signature;
    const inputs = this.buildInputs();
    const result = reduceList(
      this.listState,
      { kind: LIST_ACTION_KIND.commit },
      inputs,
    );
    this.effects.run(result.effects, inputs);
  }

  ngOnDestroy(): void {
    this.customScroll.dispose();
    this.effects.dispose();
    this.nestingMemo?.detach();
  }

  private recomputeView(): void {
    const metrics = this.listState.metrics;
    this.itemCount = metrics.count;
    const styles = resolveListStyles({
      isHorizontal: this.isHorizontal,
      isInverted: this.isInverted,
      total: metrics.total,
      hasHeader: this.headerDir !== undefined,
      style: this.style,
      contentContainerStyle: this.contentContainerStyle,
      listHeaderComponentStyle: this.listHeaderComponentStyle,
      listFooterComponentStyle: this.listFooterComponentStyle,
      anchorStyle: anchorHostStyle(this.elementRef),
      maintainVisibleContentPosition: this.maintainVisibleContentPosition,
    });
    this.resolvedStyle = styles.style;
    this.resolvedContentContainerStyle = styles.contentContainerStyle;
    this.cellStyle = styles.cellStyle;
    this.headerStyle = styles.headerStyle;
    this.footerStyle = styles.footerStyle;
    this.resolvedMaintainVisibleContentPosition =
      styles.maintainVisibleContentPosition;
    this.rows = stampListRows({
      listState: this.listState,
      cells: this.cells,
      data: this.data,
      extraData: this.extraData,
      getItem: this.getItem,
      keyExtractor: this.keyExtractor,
      keyFor: this.keyFor,
      stickyHeaderIndices: this.stickyHeaderIndices,
      isHorizontal: this.isHorizontal,
      hasSeparators: this.separatorTemplate !== undefined,
      rendererFor:
        this.cellRendererTpl === undefined
          ? undefined
          : cell =>
              buildCellRendererContext({
                cell,
                style: this.cellStyle,
                body: this.cellBody,
                layout: (measure, event, index) =>
                  this.handleCellLayout(measure, event, index),
                focus: index => this.handleCellFocus(index),
              }),
    });
  }

  // Angular forbids an `[onLayout]` binding, so the event arrives untyped and is narrowed here
  handleCellLayout(
    measure: (event: ISymbioteEvent) => void,
    event: unknown,
    index: number,
  ): void {
    if (!isSymbioteEvent(event)) return;
    measure(event);
    const cellKey = this.keyFor(index);
    this.nesting.scope.registerCellNode(event.currentTarget, cellKey);
    this.nesting.remeasureCell(cellKey);
  }

  // Focus inside a cell keeps a viewport of cells around it mounted, like RN's focus capture
  handleCellFocus(index: number): void {
    this.dispatch({ kind: LIST_ACTION_KIND.cellFocused, index });
  }

  private scrollToPixel(offset: number, animated: boolean): void {
    const clamped = Math.max(EMPTY_OFFSET, offset);
    const target = this.isHorizontal
      ? { x: clamped, y: EMPTY_OFFSET }
      : { x: EMPTY_OFFSET, y: clamped };
    if (this.scrollNode !== null) {
      dlog(
        `Angular VirtualizedList scrollTo offset=${clamped} animated=${animated} (horizontal=${this.isHorizontal})`,
      );
      this.scrollHandle.scrollTo({ x: target.x, y: target.y, animated });
      return;
    }
    dlog(`Angular VirtualizedList scrollTo offset=${clamped} pending-ref`);
    this.commandedOffset = target;
    this.cdr.markForCheck();
  }
}
