import '@angular/compiler';
import {
  ApplicationRef,
  ChangeDetectorRef,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  inject,
  Input,
  type OnDestroy,
  TemplateRef,
  ViewChild,
} from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IDescriptor } from '@symbiote-native/components';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '../../render';
import { SymbioteHostPropsDirective } from '../../primitives';
import { FlatList } from './index';
import {
  VirtualizedList,
  VListItemDirective,
  type IRenderScrollComponent,
} from '../virtualized-list';

const ROOT_TAG = 918;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

type IRow = {
  id: string;
  label: string;
};

const initialRows: IRow[] = [
  { id: 'a', label: 'alpha' },
  { id: 'b', label: 'beta' },
];

const nextRows: IRow[] = [
  { id: 'a', label: 'alpha' },
  { id: 'b', label: 'beta' },
  { id: 'c', label: 'gamma' },
];

let customScrollCreates = 0;
let customScrollDestroys = 0;
const hosts: {
  customScroll: CustomScrollHost | null;
  flatList: FlatListCustomScrollHost | null;
  vList: VirtualizedListCustomScrollHost | null;
} = {
  customScroll: null,
  flatList: null,
  vList: null,
};

async function flush(
  appRef?: ApplicationRef,
  cdr?: ChangeDetectorRef,
): Promise<void> {
  cdr?.markForCheck();
  appRef?.tick();
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  cdr?.markForCheck();
  appRef?.tick();
  await new Promise<void>(resolve => setTimeout(resolve, 0));
}

function liveTestIds(): string[] {
  return live
    .findAllLive(live.appRoot(), node => node.payload.testID !== undefined)
    .map(node => String(node.payload.testID));
}

function liveRefreshNodes() {
  return live.findAllLive(
    live.appRoot(),
    node =>
      node.viewName === 'PullToRefreshView' ||
      node.viewName === 'RCTRefreshControl' ||
      node.viewName === 'AndroidSwipeRefreshLayout' ||
      node.viewName === 'RefreshControl',
  );
}

@Component({
  selector: 'symbiote-custom-scroll-host',
  standalone: true,
  imports: [SymbioteHostPropsDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <scroll-view #inner [symbioteHostProps]="forwardedProps">
      <ng-content></ng-content>
    </scroll-view>
  `,
})
class CustomScrollHost implements OnDestroy {
  @Input() forwardedProps?: Record<string, unknown>;
  @ViewChild('inner', { read: ElementRef })
  private inner?: ElementRef<unknown>;

  constructor() {
    customScrollCreates += 1;
    hosts.customScroll = this;
  }

  get nativeElement(): unknown {
    return this.inner?.nativeElement ?? null;
  }

  ngOnDestroy(): void {
    customScrollDestroys += 1;
    if (hosts.customScroll === this) {
      hosts.customScroll = null;
    }
  }
}

@Component({
  selector: 'symbiote-flat-list-custom-scroll-test',
  standalone: true,
  imports: [FlatList, VListItemDirective],
  template: `
    <ng-template #explicitRefreshTpl>
      <refresh-control
        testID="tpl-refresh"
        [refreshing]="true"
      ></refresh-control>
    </ng-template>
    <FlatList
      #list
      testID="rows-list"
      [data]="rows"
      [keyExtractor]="keyExtractor"
      [getItemLayout]="getItemLayout"
      [refreshing]="true"
      [refreshControl]="useTpl ? explicitRefreshTpl : refreshDescriptor"
      [renderScrollComponent]="renderScroll"
      (refresh)="onRefresh()"
      [style]="{ height: 160 }"
    >
      <ng-template vListItem let-item>
        <text [testID]="'row-' + item.id">{{ item.label }}</text>
      </ng-template>
    </FlatList>
  `,
})
class FlatListCustomScrollHost {
  readonly appRef = inject(ApplicationRef);
  readonly cdr = inject(ChangeDetectorRef);
  @ViewChild('list') list?: FlatList<IRow>;
  @ViewChild('explicitRefreshTpl', { static: true })
  explicitRefreshTpl?: TemplateRef<unknown>;

  rows: IRow[] = initialRows;
  useTpl = false;
  refreshDescriptor: IDescriptor | null = null;
  renderScroll: IRenderScrollComponent | undefined = undefined;
  refreshes = 0;

  constructor() {
    hosts.flatList = this;
  }

  keyExtractor = (item: IRow): string => item.id;
  getItemLayout = (
    _data: unknown,
    index: number,
  ): { length: number; offset: number; index: number } => ({
    length: 30,
    offset: index * 30,
    index,
  });

  onRefresh(): void {
    this.refreshes += 1;
  }
}

@Component({
  selector: 'symbiote-vlist-custom-scroll-test',
  standalone: true,
  imports: [VirtualizedList, VListItemDirective],
  template: `
    <VirtualizedList
      #vlist
      testID="v-rows-list"
      [data]="rows"
      [getItem]="getItem"
      [getItemCount]="getItemCount"
      [keyExtractor]="keyExtractor"
      [renderScrollComponent]="renderScroll"
      [style]="{ height: 160 }"
    >
      <ng-template vListItem let-item>
        <text [testID]="'vrow-' + item.id">{{ item.label }}</text>
      </ng-template>
    </VirtualizedList>
  `,
})
class VirtualizedListCustomScrollHost {
  readonly appRef = inject(ApplicationRef);
  readonly cdr = inject(ChangeDetectorRef);
  @ViewChild('vlist') vlist?: VirtualizedList<IRow>;
  rows: IRow[] = initialRows;

  constructor() {
    hosts.vList = this;
  }

  getItem = (data: unknown, index: number): IRow => (data as IRow[])[index]!;
  getItemCount = (data: unknown): number => (data as IRow[]).length;
  keyExtractor = (item: IRow): string => item.id;
  renderScroll: IRenderScrollComponent = scrollProps => ({
    component: CustomScrollHost,
    props: { ...scrollProps, testID: 'v-custom-scroll' },
  });
}

describe('Angular list custom scroll and explicit refreshControl', () => {
  beforeEach(() => {
    fabric.reset();
    customScrollCreates = 0;
    customScrollDestroys = 0;
    hosts.customScroll = null;
    hosts.flatList = null;
    hosts.vList = null;
  });

  afterEach(() => {
    unmount(ROOT_TAG);
  });

  it('gives explicit refreshControl descriptor precedence over default refreshing/onRefresh', async () => {
    mount(ROOT_TAG, FlatListCustomScrollHost);
    const host = hosts.flatList!;
    await flush(host.appRef, host.cdr);

    expect(liveRefreshNodes().length).toBeGreaterThan(0);

    host.refreshDescriptor = {
      type: 'refresh-control',
      props: { testID: 'explicit-refresh', refreshing: true },
      children: [],
    };
    await flush(host.appRef, host.cdr);

    expect(liveTestIds()).toContain('explicit-refresh');
    expect(
      liveRefreshNodes().filter(
        node => node.payload.testID !== 'explicit-refresh',
      ),
    ).toHaveLength(0);

    host.refreshDescriptor = null;
    await flush(host.appRef, host.cdr);

    expect(liveTestIds()).not.toContain('explicit-refresh');
    expect(liveRefreshNodes().length).toBeGreaterThan(0);
  });

  it('supports TemplateRef refreshControl over default refreshing/onRefresh', async () => {
    mount(ROOT_TAG, FlatListCustomScrollHost);
    const host = hosts.flatList!;
    await flush(host.appRef, host.cdr);
    host.useTpl = true;
    await flush(host.appRef, host.cdr);

    expect(liveTestIds()).toContain('tpl-refresh');
    expect(
      liveRefreshNodes().filter(node => node.payload.testID !== 'tpl-refresh'),
    ).toHaveLength(0);
  });

  it('renders live FlatList rows inside renderScrollComponent with stable host identity and cleanup', async () => {
    mount(ROOT_TAG, FlatListCustomScrollHost);
    const host = hosts.flatList!;
    await flush(host.appRef, host.cdr);
    host.renderScroll = scrollProps => ({
      component: CustomScrollHost,
      props: { ...scrollProps, testID: 'custom-scroll-host' },
    });
    await flush(host.appRef, host.cdr);

    expect(customScrollCreates).toBe(1);
    expect(customScrollDestroys).toBe(0);
    expect(liveTestIds()).toContain('custom-scroll-host');
    expect(liveTestIds()).toContain('row-a');
    expect(liveTestIds()).toContain('row-b');

    const firstNode = host.list?.getScrollNode();
    expect(firstNode).not.toBeNull();

    host.rows = nextRows;
    await flush(host.appRef, host.cdr);

    expect(customScrollCreates).toBe(1);
    expect(customScrollDestroys).toBe(0);
    expect(liveTestIds()).toContain('row-c');
    expect(host.list?.getScrollNode()).toBe(firstNode);

    unmount(ROOT_TAG);
    expect(customScrollDestroys).toBe(1);
    expect(hosts.customScroll).toBeNull();
  });

  it('renders live VirtualizedList rows inside renderScrollComponent with scroll node identity and cleanup', async () => {
    mount(ROOT_TAG, VirtualizedListCustomScrollHost);
    const host = hosts.vList!;
    await flush(host.appRef, host.cdr);

    expect(customScrollCreates).toBe(1);
    expect(liveTestIds()).toContain('v-custom-scroll');
    expect(liveTestIds()).toContain('vrow-a');
    expect(liveTestIds()).toContain('vrow-b');
    expect(host.vlist?.getScrollNode()).not.toBeNull();

    unmount(ROOT_TAG);
    expect(customScrollDestroys).toBe(1);
  });
});
