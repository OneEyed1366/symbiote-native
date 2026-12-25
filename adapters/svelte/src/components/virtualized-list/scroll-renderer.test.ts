// Headless tests for `renderScrollComponent` and `refreshControl` on `VirtualizedList`

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compile } from 'svelte/compiler';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Component } from 'svelte';
import {
  createLiveTree,
  installRecordingFabric,
  type ILiveNode,
} from '@symbiote-native/test-utils';
import '../../register';
import { mount, unmount } from '../../render';

if (globalThis.window === undefined)
  Object.assign(globalThis, { window: globalThis });
if (globalThis.navigator === undefined) {
  Object.assign(globalThis, { navigator: { product: 'ReactNative' } });
}

const ROOT_TAG = 91_210;
const SCROLL_VIEW = 'RCTScrollView';
const REFRESH_CONTROL = 'PullToRefreshView';
const VIEWPORT = 300;
const LIST_OUT = join(__dirname, '.smoke-compiled-scroll-renderer-list.mjs');
const ROOT_OUTS: string[] = [];

const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(() => fabric.reset());
afterEach(() => {
  unmount(ROOT_TAG);
  rmSync(LIST_OUT, { force: true });
  for (const out of ROOT_OUTS) rmSync(out, { force: true });
});

const COMPILE_OPTIONS = {
  generate: 'client',
  fragments: 'tree',
  css: 'external',
} as const;

function compileToFile(source: string, filename: string, out: string): void {
  writeFileSync(out, compile(source, { ...COMPILE_OPTIONS, filename }).js.code);
}

function compileVirtualizedList(): void {
  compileToFile(
    readFileSync(join(__dirname, 'index.svelte'), 'utf8'),
    'VirtualizedList.svelte',
    LIST_OUT,
  );
}

async function mountRoot(
  source: string,
  props: Record<string, unknown> = {},
): Promise<void> {
  compileVirtualizedList();
  const rootOut = join(
    __dirname,
    `.smoke-compiled-scroll-renderer-root-${ROOT_OUTS.length}.mjs`,
  );
  ROOT_OUTS.push(rootOut);
  compileToFile(source, 'ScrollRendererRoot.svelte', rootOut);
  const mod: unknown = await import(`file://${rootOut}`);
  if (mod === null || typeof mod !== 'object' || !('default' in mod)) {
    throw new Error('ScrollRendererRoot.svelte produced no default export');
  }
  const root = mod.default as Component;
  mount(ROOT_TAG, root, props);
  await tick();
}

function findScroll(): ILiveNode {
  const scroll = live.findLive(
    live.appRoot(),
    node => node.viewName === SCROLL_VIEW,
  );
  if (scroll === undefined) throw new Error('no scroll view was committed');
  return scroll;
}

function findRefreshControls(): ILiveNode[] {
  const found: ILiveNode[] = [];
  const walk = (node: ILiveNode): void => {
    if (node.viewName === REFRESH_CONTROL) found.push(node);
    for (const child of node.children) walk(child);
  };
  walk(live.nodeOf(live.appRoot()));
  return found;
}

function findTexts(): string[] {
  return live.texts(live.appRoot());
}

describe('Svelte VirtualizedList renderScrollComponent and refreshControl', () => {
  it('wraps the list body inside a custom scroll component and forwards scroll props', async () => {
    await mountRoot(
      `<script>
        import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
        function getItem(source, index) { return source[index]; }
        function getItemCount(source) { return source.length; }
      </script>
      {#snippet cell(info)}<text p={{}}>{info.item}</text>{/snippet}
      {#snippet customScroll(scrollProps)}
        <view p={{ testID: 'custom-wrapper' }}>
          <scroll-view p={scrollProps} {...scrollProps}>
            {@render scrollProps.refreshControl?.()}
            {@render scrollProps.children()}
          </scroll-view>
        </view>
      {/snippet}
      <VirtualizedList
        data={['a', 'b', 'c']}
        {getItem}
        {getItemCount}
        item={cell}
        renderScrollComponent={customScroll}
        contentContainerStyle={{ paddingBottom: 12 }}
      />`,
    );

    const wrapper = live.findLive(
      live.appRoot(),
      node => node.payload.testID === 'custom-wrapper',
    );
    expect(wrapper).toBeDefined();
    const scroll = findScroll();
    expect(findTexts()).toEqual(['a', 'b', 'c']);
    fabric.fireEvent(scroll.instanceHandle, 'topLayout', {
      layout: { x: 0, y: 0, width: 320, height: VIEWPORT },
    });
    await tick();
    expect(findTexts()).toEqual(['a', 'b', 'c']);
  });

  it('connects the imperative handle to the inner scroll view rendered by renderScrollComponent', async () => {
    const source = `<script>
      import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
      let { onListRef } = $props();
      let list = $state(null);
      $effect(() => { onListRef(list); });
      function getItem(source, index) { return source[index]; }
      function getItemCount(source) { return source.length; }
    </script>
    {#snippet cell(info)}<text p={{}}>{info.item}</text>{/snippet}
    {#snippet customScroll(scrollProps)}
      <view p={{ testID: 'handle-wrapper' }}>
        <scroll-view p={scrollProps} {...scrollProps}>
          {@render scrollProps.children()}
        </scroll-view>
      </view>
    {/snippet}
    <VirtualizedList
      bind:this={list}
      data={['a', 'b']}
      {getItem}
      {getItemCount}
      item={cell}
      renderScrollComponent={customScroll}
    />`;
    let listRef: {
      scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
      getScrollNode: () => unknown;
    } | null = null;
    await mountRoot(source, {
      onListRef: (ref: typeof listRef) => {
        listRef = ref;
      },
    });

    const scroll = findScroll();
    expect(listRef).not.toBeNull();
    expect(listRef?.getScrollNode()).not.toBeNull();
    const commandsBefore = fabric.commands.length;
    listRef?.scrollToOffset({ offset: 40, animated: false });
    await tick();
    expect(fabric.commands).toHaveLength(commandsBefore + 1);
    expect(fabric.commands[commandsBefore]?.commandName).toBe('scrollTo');
    expect(fabric.commands[commandsBefore]?.args).toEqual([0, 40, false]);
    expect(fabric.commands[commandsBefore]?.viewName).toBe(SCROLL_VIEW);
    expect(scroll.viewName).toBe(SCROLL_VIEW);
  });

  it('prefers explicit refreshControl over onRefresh and updates refreshing reactively', async () => {
    const source = `<script>
      import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
      let { onExplicitRefresh, onFallbackRefresh, expose } = $props();
      let refreshing = $state(false);
      expose((v) => { refreshing = v; });
      function getItem(source, index) { return source[index]; }
      function getItemCount(source) { return source.length; }
    </script>
    {#snippet cell(info)}<text p={{}}>{info.item}</text>{/snippet}
    {#snippet explicitRefresh()}
      <refresh-control p={{ refreshing, onRefresh: onExplicitRefresh, testID: 'explicit-rc' }} />
    {/snippet}
    {#snippet customScroll(scrollProps)}
      <scroll-view p={scrollProps} {...scrollProps}>
        {@render scrollProps.refreshControl?.()}
        {@render scrollProps.children()}
      </scroll-view>
    {/snippet}
    <VirtualizedList
      data={['a']}
      {getItem}
      {getItemCount}
      item={cell}
      onRefresh={onFallbackRefresh}
      refreshing={false}
      refreshControl={explicitRefresh}
      renderScrollComponent={customScroll}
    />`;
    const onExplicitRefresh = vi.fn();
    const onFallbackRefresh = vi.fn();
    let setRefreshing: ((value: boolean) => void) | undefined;
    await mountRoot(source, {
      onExplicitRefresh,
      onFallbackRefresh,
      expose: (fn: (v: boolean) => void) => {
        setRefreshing = fn;
      },
    });

    let controls = findRefreshControls();
    expect(controls).toHaveLength(1);
    expect(controls[0].payload.testID).toBe('explicit-rc');
    expect(controls[0].payload.refreshing).toBe(false);

    setRefreshing?.(true);
    await tick();
    controls = findRefreshControls();
    expect(controls).toHaveLength(1);
    expect(controls[0].payload.refreshing).toBe(true);
  });

  it('falls back to onRefresh control when refreshControl is null', async () => {
    const source = `<script>
      import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
      let { onRefresh } = $props();
      function getItem(source, index) { return source[index]; }
      function getItemCount(source) { return source.length; }
    </script>
    {#snippet cell(info)}<text p={{}}>{info.item}</text>{/snippet}
    {#snippet customScroll(scrollProps)}
      <scroll-view p={scrollProps} {...scrollProps}>
        {@render scrollProps.refreshControl?.()}
        {@render scrollProps.children()}
      </scroll-view>
    {/snippet}
    <VirtualizedList
      data={['a']}
      {getItem}
      {getItemCount}
      item={cell}
      {onRefresh}
      refreshing={true}
      refreshControl={null}
      renderScrollComponent={customScroll}
    />`;
    const onRefresh = vi.fn();
    await mountRoot(source, { onRefresh });

    const controls = findRefreshControls();
    expect(controls).toHaveLength(1);
    expect(controls[0].payload.refreshing).toBe(true);
  });

  it('renders explicit refreshControl without renderScrollComponent', async () => {
    const source = `<script>
      import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
      let { onExplicitRefresh } = $props();
      function getItem(source, index) { return source[index]; }
      function getItemCount(source) { return source.length; }
    </script>
    {#snippet cell(info)}<text p={{}}>{info.item}</text>{/snippet}
    {#snippet explicitRefresh()}
      <refresh-control p={{ refreshing: true, onRefresh: onExplicitRefresh, testID: 'standalone-rc' }} />
    {/snippet}
    <VirtualizedList
      data={['a']}
      {getItem}
      {getItemCount}
      item={cell}
      onRefresh={() => {}}
      refreshing={false}
      refreshControl={explicitRefresh}
    />`;
    const onExplicitRefresh = vi.fn();
    await mountRoot(source, { onExplicitRefresh });

    const controls = findRefreshControls();
    expect(controls).toHaveLength(1);
    expect(controls[0].payload.testID).toBe('standalone-rc');
    expect(controls[0].payload.refreshing).toBe(true);
  });

  it('updates horizontal on scrollProps and switches scroll node when axis flips', async () => {
    const source = `<script>
      import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
      let { expose } = $props();
      let horizontal = $state(false);
      expose((v) => { horizontal = v; });
      function getItem(source, index) { return source[index]; }
      function getItemCount(source) { return source.length; }
    </script>
    {#snippet cell(info)}<text p={{}}>{info.item}</text>{/snippet}
    {#snippet customScroll(scrollProps)}
      {#if scrollProps.horizontal}
        <horizontal-scroll-view p={{ ...scrollProps, testID: 'horiz-scroll' }} {...scrollProps}>
          {@render scrollProps.children()}
        </horizontal-scroll-view>
      {:else}
        <scroll-view p={{ ...scrollProps, testID: 'vert-scroll' }} {...scrollProps}>
          {@render scrollProps.children()}
        </scroll-view>
      {/if}
    {/snippet}
    <VirtualizedList
      data={['a', 'b']}
      {getItem}
      {getItemCount}
      item={cell}
      {horizontal}
      renderScrollComponent={customScroll}
    />`;
    let setHorizontal: ((value: boolean) => void) | undefined;
    await mountRoot(source, {
      expose: (fn: (v: boolean) => void) => {
        setHorizontal = fn;
      },
    });

    expect(findScroll().payload.testID).toBe('vert-scroll');
    setHorizontal?.(true);
    await tick();
    expect(findScroll().payload.testID).toBe('horiz-scroll');
  });

  it('ignores renderScrollComponent and refreshControl inside a nested list of the same orientation', async () => {
    const source = `<script>
      import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
      let { customCalled } = $props();
      function getItem(source, index) { return source[index]; }
      function getItemCount(source) { return source.length; }
    </script>
    {#snippet innerCell(info)}<text p={{}}>{info.item}</text>{/snippet}
    {#snippet nestedRefresh()}
      <refresh-control p={{ refreshing: true, onRefresh: () => {}, testID: 'nested-rc' }} />
    {/snippet}
    {#snippet nestedScroll(scrollProps)}
      {customCalled()}
      <scroll-view p={scrollProps} {...scrollProps}>
        {@render scrollProps.children()}
      </scroll-view>
    {/snippet}
    {#snippet outerCell()}
      <VirtualizedList
        data={['nested']}
        {getItem}
        {getItemCount}
        item={innerCell}
        refreshControl={nestedRefresh}
        renderScrollComponent={nestedScroll}
      />
    {/snippet}
    <VirtualizedList
      data={['outer']}
      {getItem}
      {getItemCount}
      item={outerCell}
    />`;
    const customCalled = vi.fn();
    await mountRoot(source, { customCalled });

    expect(customCalled).not.toHaveBeenCalled();
    expect(findRefreshControls()).toHaveLength(0);
    expect(findTexts()).toContain('nested');
  });

  it('preserves sticky headers inside custom renderScrollComponent', async () => {
    await mountRoot(
      `<script>
        import VirtualizedList from './.smoke-compiled-scroll-renderer-list.mjs';
        function getItem(source, index) { return source[index]; }
        function getItemCount(source) { return source.length; }
      </script>
      {#snippet cell(info)}<text p={{}}>{info.item}</text>{/snippet}
      {#snippet customScroll(scrollProps)}
        <scroll-view p={scrollProps} {...scrollProps}>
          {@render scrollProps.children()}
        </scroll-view>
      {/snippet}
      <VirtualizedList
        data={['hdr', 'row']}
        {getItem}
        {getItemCount}
        item={cell}
        stickyHeaderIndices={[0]}
        renderScrollComponent={customScroll}
      />`,
    );

    const scroll = findScroll();
    expect(scroll.payload.stickyHeaderIndices).toBeUndefined();
    expect(findTexts()).toEqual(['hdr', 'row']);
  });
});
