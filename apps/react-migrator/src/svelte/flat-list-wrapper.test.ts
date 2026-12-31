// Headless lifecycle tests for ported FlatList and LegacyFlatList with untyped snippets

import '../slow-compile.fixture';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
  type ILiveNode,
} from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const SCROLL_VIEW = 'RCTScrollView';
const REFRESH_CONTROL = 'PullToRefreshView';

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

function findByTestID(
  live: ReturnType<typeof createLiveTree>,
  testID: string,
): ILiveNode | undefined {
  return live.findLive(live.appRoot(), node => node.props.testID === testID);
}

function findRefreshControls(
  live: ReturnType<typeof createLiveTree>,
): ILiveNode[] {
  const found: ILiveNode[] = [];
  const walk = (node: ILiveNode): void => {
    if (node.viewName === REFRESH_CONTROL) found.push(node);
    for (const child of node.children) walk(child);
  };
  walk(live.nodeOf(live.appRoot()));
  return found;
}

function findScrollView(
  live: ReturnType<typeof createLiveTree>,
): ILiveNode | undefined {
  return live.findLive(live.appRoot(), node => node.viewName === SCROLL_VIEW);
}

function compileHost(outDir: string, filename: string, source: string): string {
  const target = join(outDir, filename.replace(/\.svelte$/, '.mjs'));
  const compiled = compile(source, {
    filename,
    generate: 'client',
    fragments: 'tree',
    css: 'external',
  });
  writeFileSync(target, compiled.js.code);
  return target;
}

it('runs ported LegacyFlatList lifecycle through LegacyScrollView wrapper with untyped snippets', async () => {
  const port = portSource(
    'svelte-legacy-flat-list-wrapper',
    {
      'index.ts': "export * from './GestureComponents';",
      'LegacyScrollView.tsx': `
        import React from 'react';
        export const LegacyScrollView = (_props: any) => null;
      `,
      'GestureComponents.tsx': `
        import * as React from 'react';
        import { FlatList as RNFlatList } from 'react-native';
        import { LegacyScrollView } from './LegacyScrollView';
        const toArray = (value: unknown) => (Array.isArray(value) ? value : [value]);
        export const LegacyFlatList = (props: any) => {
          const refreshControlGestureRef = React.useRef(null);
          const { waitFor, refreshControl, ...rest } = props;
          const flatListProps: Record<string, unknown> = {};
          const scrollViewProps: Record<string, unknown> = {};
          for (const [propName, value] of Object.entries(rest)) {
            if (propName === 'disallowInterruption') scrollViewProps[propName] = value;
            else flatListProps[propName] = value;
          }
          return (
            <RNFlatList
              {...flatListProps}
              renderScrollComponent={(scrollProps) => (
                <LegacyScrollView
                  {...{
                    ...scrollProps,
                    ...scrollViewProps,
                    waitFor: [...toArray(waitFor ?? []), refreshControlGestureRef],
                  }}
                />
              )}
              refreshControl={refreshControl}
            />
          );
        };
      `,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(port, 'LegacyFlatList')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);

  const generatedList = readFileSync(
    join(port.outDir, 'LegacyFlatList.svelte'),
    'utf8',
  );
  expect(generatedList).toContain('{#snippet ');
  expect(generatedList).toContain('renderScrollComponent={');

  // Svelte wrapper renders `refreshControl` and `children` snippets onto the inner scroll host
  writeFileSync(
    join(port.outDir, 'LegacyScrollView.svelte'),
    `<script>
      let { waitFor, refreshControl, children, ...rest } = $props();
    </script>
    <view p={{ testID: 'legacy-wrapper' }}>
      <scroll-view p={rest} {...rest}>
        {@render refreshControl?.()}
        {@render children?.()}
      </scroll-view>
    </view>`,
  );
  writeFileSync(
    join(port.outDir, 'LegacyFlatList.svelte'),
    generatedList.replace(
      "import { LegacyScrollView } from './LegacyScrollView';",
      "import LegacyScrollView from './LegacyScrollView.svelte';",
    ),
  );

  const hostFile = compileHost(
    port.outDir,
    'LegacyHost.svelte',
    `<script>
      import LegacyFlatList from './LegacyFlatList.svelte';
      let { onExplicitRefresh, onFallbackRefresh, expose } = $props();
      let useExplicit = $state(true);
      let refreshing = $state(false);
      expose({
        setRefreshing: (v) => { refreshing = v; },
        setUseExplicit: (v) => { useExplicit = v; },
      });
    </script>
    {#snippet header()}<text p={{ testID: 'header' }}>Header</text>{/snippet}
    {#snippet row(info)}<text p={{ testID: 'row-' + info.item }}>{info.item}</text>{/snippet}
    {#snippet explicitRc()}
      <refresh-control p={{ testID: 'explicit-rc', refreshing, onRefresh: onExplicitRefresh }} />
    {/snippet}
    <LegacyFlatList
      data={['alpha', 'beta']}
      keyExtractor={(item) => item}
      {header}
      item={row}
      onRefresh={onFallbackRefresh}
      refreshing={false}
      refreshControl={useExplicit ? explicitRc : null}
    />`,
  );

  const { default: LegacyHost } = await import(/* @vite-ignore */ hostFile);
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const root = 91_312;
  let controlsApi:
    | {
        setRefreshing: (v: boolean) => void;
        setUseExplicit: (v: boolean) => void;
      }
    | undefined;

  mount(root, LegacyHost, {
    onExplicitRefresh: vi.fn(),
    onFallbackRefresh: vi.fn(),
    expose: (api: typeof controlsApi) => {
      controlsApi = api;
    },
  });
  try {
    await tick();

    expect(findByTestID(live, 'legacy-wrapper')).toBeDefined();
    expect(findScrollView(live)).toBeDefined();
    expect(live.texts(live.appRoot())).toEqual(['Header', 'alpha', 'beta']);

    let controls = findRefreshControls(live);
    expect(controls).toHaveLength(1);
    expect(controls[0].props.testID).toBe('explicit-rc');
    expect(controls[0].props.refreshing).toBe(false);

    controlsApi?.setRefreshing(true);
    await tick();
    controls = findRefreshControls(live);
    expect(controls).toHaveLength(1);
    expect(controls[0].props.refreshing).toBe(true);

    controlsApi?.setUseExplicit(false);
    await tick();
    controls = findRefreshControls(live);
    expect(controls).toHaveLength(1);
    expect(controls[0].props.testID).toBeUndefined();
  } finally {
    unmount(root);
  }
});

it('runs ported v3 FlatList lifecycle through ScrollView wrapper with untyped snippets', async () => {
  const port = portSource(
    'svelte-v3-flat-list-wrapper',
    {
      'index.ts': "export * from './GestureComponents';",
      'ScrollView.tsx': `
        import React from 'react';
        export const ScrollView = (_props: any) => null;
      `,
      'GestureComponents.tsx': `
        import * as React from 'react';
        import { FlatList as RNFlatList } from 'react-native';
        import { ScrollView } from './ScrollView';
        export const FlatList = (props: any) => {
          const { refreshControl, ref, onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER, ...rest } = props;
          const updateGesture = (gesture: unknown) => {
            onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?.(gesture);
          };
          const flatListProps: Record<string, unknown> = {};
          const scrollViewProps: Record<string, unknown> = {};
          for (const [propName, value] of Object.entries(rest)) {
            if (propName === 'disallowInterruption') scrollViewProps[propName] = value;
            else flatListProps[propName] = value;
          }
          return (
            <RNFlatList
              ref={ref}
              {...flatListProps}
              renderScrollComponent={(scrollProps) => (
                <ScrollView
                  onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={updateGesture}
                  {...{
                    ...scrollProps,
                    ...scrollViewProps,
                  }}
                />
              )}
              refreshControl={refreshControl}
            />
          );
        };
      `,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(port, 'FlatList')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);

  const generatedList = readFileSync(
    join(port.outDir, 'FlatList.svelte'),
    'utf8',
  );
  expect(generatedList).toContain('{#snippet ');
  expect(generatedList).toContain('renderScrollComponent={');

  // Svelte wrapper renders `refreshControl` and `children` snippets onto the inner scroll host
  writeFileSync(
    join(port.outDir, 'ScrollView.svelte'),
    `<script>
      let { onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER, refreshControl, children, ...rest } = $props();
    </script>
    <view p={{ testID: 'v3-wrapper' }}>
      <scroll-view p={rest} {...rest}>
        {@render refreshControl?.()}
        {@render children?.()}
      </scroll-view>
    </view>`,
  );
  writeFileSync(
    join(port.outDir, 'FlatList.svelte'),
    generatedList.replace(
      "import { ScrollView } from './ScrollView';",
      "import ScrollView from './ScrollView.svelte';",
    ),
  );

  const hostFile = compileHost(
    port.outDir,
    'V3Host.svelte',
    `<script>
      import FlatList from './FlatList.svelte';
      let { onExplicitRefresh, onFallbackRefresh, expose } = $props();
      let useExplicit = $state(true);
      let refreshing = $state(false);
      expose({
        setRefreshing: (v) => { refreshing = v; },
        setUseExplicit: (v) => { useExplicit = v; },
      });
    </script>
    {#snippet header()}<text p={{ testID: 'header' }}>Top</text>{/snippet}
    {#snippet row(info)}<text p={{ testID: 'row-' + info.item }}>{info.item}</text>{/snippet}
    {#snippet explicitRc()}
      <refresh-control p={{ testID: 'explicit-rc', refreshing, onRefresh: onExplicitRefresh }} />
    {/snippet}
    <FlatList
      data={['one', 'two']}
      keyExtractor={(item) => item}
      {header}
      item={row}
      onRefresh={onFallbackRefresh}
      refreshing={false}
      refreshControl={useExplicit ? explicitRc : null}
    />`,
  );

  const { default: V3Host } = await import(/* @vite-ignore */ hostFile);
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const root = 91_313;
  let controlsApi:
    | {
        setRefreshing: (v: boolean) => void;
        setUseExplicit: (v: boolean) => void;
      }
    | undefined;

  mount(root, V3Host, {
    onExplicitRefresh: vi.fn(),
    onFallbackRefresh: vi.fn(),
    expose: (api: typeof controlsApi) => {
      controlsApi = api;
    },
  });
  try {
    await tick();

    expect(findByTestID(live, 'v3-wrapper')).toBeDefined();
    expect(findScrollView(live)).toBeDefined();
    expect(live.texts(live.appRoot())).toEqual(['Top', 'one', 'two']);

    let controls = findRefreshControls(live);
    expect(controls).toHaveLength(1);
    expect(controls[0].props.testID).toBe('explicit-rc');
    expect(controls[0].props.refreshing).toBe(false);

    controlsApi?.setRefreshing(true);
    await tick();
    controls = findRefreshControls(live);
    expect(controls).toHaveLength(1);
    expect(controls[0].props.refreshing).toBe(true);

    controlsApi?.setUseExplicit(false);
    await tick();
    controls = findRefreshControls(live);
    expect(controls).toHaveLength(1);
    expect(controls[0].props.testID).toBeUndefined();
  } finally {
    unmount(root);
  }
});

it('runs unmodified v3 FlatList and ScrollView wrapper with handle identity and row lifecycle', async () => {
  const port = portSource(
    'svelte-v3-flat-list-unmodified',
    {
      'index.ts': "export * from './GestureComponents';",
      'ScrollView.tsx': `
        import React from 'react';
        import { ScrollView as RNScrollView, View } from 'react-native';
        export const ScrollView = ({ children, onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER, ...rest }: any) => (
          <View testID="v3-unmod-wrapper">
            <RNScrollView {...rest}>
              {children}
            </RNScrollView>
          </View>
        );
      `,
      'GestureComponents.tsx': `
        import * as React from 'react';
        import { FlatList as RNFlatList } from 'react-native';
        import { ScrollView } from './ScrollView';
        export const FlatList = (props: any) => {
          const { refreshControl, ref, onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER, ...rest } = props;
          const updateGesture = (gesture: unknown) => {
            onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?.(gesture);
          };
          const flatListProps: Record<string, unknown> = {};
          const scrollViewProps: Record<string, unknown> = {};
          for (const [propName, value] of Object.entries(rest)) {
            if (propName === 'disallowInterruption') scrollViewProps[propName] = value;
            else flatListProps[propName] = value;
          }
          return (
            <RNFlatList
              ref={ref}
              {...flatListProps}
              renderScrollComponent={(scrollProps) => (
                <ScrollView
                  onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={updateGesture}
                  {...{
                    ...scrollProps,
                    ...scrollViewProps,
                  }}
                />
              )}
              refreshControl={refreshControl}
            />
          );
        };
      `,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(port, 'FlatList')).toBe('ported');
  expect(statusOf(port, 'ScrollView')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);

  const generatedList = readFileSync(
    join(port.outDir, 'FlatList.svelte'),
    'utf8',
  );
  expect(generatedList).toContain(
    "import ScrollView from './ScrollView.svelte';",
  );
  expect(generatedList).toContain('{#snippet ');
  expect(generatedList).toContain('renderScrollComponent={');

  const hostFile = compileHost(
    port.outDir,
    'V3UnmodifiedHost.svelte',
    `<script>
      import { captureHost } from '@symbiote-native/svelte/native-view-bridge';
      import FlatList from './FlatList.svelte';
      let { onNode, expose } = $props();
      let items = $state(['one', 'two']);
      expose({
        setItems: (next) => { items = next; },
      });
    </script>
    {#snippet header()}<text p={{ testID: 'header' }}>Top</text>{/snippet}
    {#snippet row(info)}<text p={{ testID: 'row-' + info.item }}>{info.item}</text>{/snippet}
    <FlatList
      data={items}
      keyExtractor={(item) => item}
      {header}
      item={row}
      {@attach captureHost(onNode)}
    />`,
  );

  const { default: Host } = await import(/* @vite-ignore */ hostFile);
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const root = 91_314;
  let capturedNode: {
    handle?: object;
    scrollTo?: (params: { x: number; y: number; animated?: boolean }) => void;
  } | null = null;
  let api: { setItems: (next: string[]) => void } | undefined;

  mount(root, Host, {
    onNode: (node: typeof capturedNode) => {
      capturedNode = node;
    },
    expose: (nextApi: typeof api) => {
      api = nextApi;
    },
  });
  try {
    await tick();

    expect(findByTestID(live, 'v3-unmod-wrapper')).toBeDefined();
    const scroll = findScrollView(live);
    expect(scroll).toBeDefined();
    expect(capturedNode).not.toBeNull();
    expect(capturedNode).toBe(scroll?.handle);
    expect(live.texts(live.appRoot())).toEqual(['Top', 'one', 'two']);

    const commandsBefore = fabric.commands.length;
    capturedNode?.scrollTo?.({ x: 0, y: 80, animated: false });
    await tick();
    expect(fabric.commands).toHaveLength(commandsBefore + 1);
    expect(fabric.commands[commandsBefore]?.commandName).toBe('scrollTo');
    expect(fabric.commands[commandsBefore]?.args).toEqual([0, 80, false]);
    expect(fabric.commands[commandsBefore]?.viewName).toBe(SCROLL_VIEW);
    expect(fabric.commands[commandsBefore]?.handle).toBe(scroll?.handle);

    api?.setItems(['one', 'three']);
    await tick();
    expect(live.texts(live.appRoot())).toEqual(['Top', 'one', 'three']);
  } finally {
    unmount(root);
  }
  expect(capturedNode).toBeNull();
});

it('runs unmodified LegacyFlatList and LegacyScrollView wrapper with handle identity and row lifecycle', async () => {
  const port = portSource(
    'svelte-legacy-flat-list-unmodified',
    {
      'index.ts': "export * from './GestureComponents';",
      'LegacyScrollView.tsx': `
        import React from 'react';
        import { ScrollView, View } from 'react-native';
        export const LegacyScrollView = ({ children, waitFor, ...rest }: any) => (
          <View testID="legacy-unmod-wrapper">
            <ScrollView {...rest}>
              {children}
            </ScrollView>
          </View>
        );
      `,
      'GestureComponents.tsx': `
        import * as React from 'react';
        import { FlatList as RNFlatList } from 'react-native';
        import { LegacyScrollView } from './LegacyScrollView';
        const toArray = (value: unknown) => (Array.isArray(value) ? value : [value]);
        export const LegacyFlatList = (props: any) => {
          const refreshControlGestureRef = React.useRef(null);
          const { waitFor, refreshControl, ...rest } = props;
          const flatListProps: Record<string, unknown> = {};
          const scrollViewProps: Record<string, unknown> = {};
          for (const [propName, value] of Object.entries(rest)) {
            if (propName === 'disallowInterruption') scrollViewProps[propName] = value;
            else flatListProps[propName] = value;
          }
          return (
            <RNFlatList
              {...flatListProps}
              renderScrollComponent={(scrollProps) => (
                <LegacyScrollView
                  {...{
                    ...scrollProps,
                    ...scrollViewProps,
                    waitFor: [...toArray(waitFor ?? []), refreshControlGestureRef],
                  }}
                />
              )}
              refreshControl={refreshControl}
            />
          );
        };
      `,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(port, 'LegacyFlatList')).toBe('ported');
  expect(statusOf(port, 'LegacyScrollView')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);

  const generatedList = readFileSync(
    join(port.outDir, 'LegacyFlatList.svelte'),
    'utf8',
  );
  expect(generatedList).toContain(
    "import LegacyScrollView from './LegacyScrollView.svelte';",
  );
  expect(generatedList).toContain('{#snippet ');
  expect(generatedList).toContain('renderScrollComponent={');

  const hostFile = compileHost(
    port.outDir,
    'LegacyUnmodifiedHost.svelte',
    `<script>
      import { captureHost } from '@symbiote-native/svelte/native-view-bridge';
      import LegacyFlatList from './LegacyFlatList.svelte';
      let { onNode, expose } = $props();
      let items = $state(['alpha', 'beta']);
      expose({
        setItems: (next) => { items = next; },
      });
    </script>
    {#snippet header()}<text p={{ testID: 'header' }}>Header</text>{/snippet}
    {#snippet row(info)}<text p={{ testID: 'row-' + info.item }}>{info.item}</text>{/snippet}
    <LegacyFlatList
      data={items}
      keyExtractor={(item) => item}
      {header}
      item={row}
      {@attach captureHost(onNode)}
    />`,
  );

  const { default: Host } = await import(/* @vite-ignore */ hostFile);
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const root = 91_315;
  let capturedNode: {
    handle?: object;
    scrollTo?: (params: { x: number; y: number; animated?: boolean }) => void;
  } | null = null;
  let api: { setItems: (next: string[]) => void } | undefined;

  mount(root, Host, {
    onNode: (node: typeof capturedNode) => {
      capturedNode = node;
    },
    expose: (nextApi: typeof api) => {
      api = nextApi;
    },
  });
  try {
    await tick();

    expect(findByTestID(live, 'legacy-unmod-wrapper')).toBeDefined();
    const scroll = findScrollView(live);
    expect(scroll).toBeDefined();
    expect(capturedNode).not.toBeNull();
    expect(capturedNode).toBe(scroll?.handle);
    expect(live.texts(live.appRoot())).toEqual(['Header', 'alpha', 'beta']);

    const commandsBefore = fabric.commands.length;
    capturedNode?.scrollTo?.({ x: 0, y: 64, animated: false });
    await tick();
    expect(fabric.commands).toHaveLength(commandsBefore + 1);
    expect(fabric.commands[commandsBefore]?.commandName).toBe('scrollTo');
    expect(fabric.commands[commandsBefore]?.args).toEqual([0, 64, false]);
    expect(fabric.commands[commandsBefore]?.viewName).toBe(SCROLL_VIEW);
    expect(fabric.commands[commandsBefore]?.handle).toBe(scroll?.handle);

    api?.setItems(['alpha', 'gamma']);
    await tick();
    expect(live.texts(live.appRoot())).toEqual(['Header', 'alpha', 'gamma']);
  } finally {
    unmount(root);
  }
  expect(capturedNode).toBeNull();
});

it('attaches once to the direct rest target and skips unrelated spreads when rest keys are enumerated', async () => {
  const port = portSource(
    'svelte-rest-unrelated-spread',
    {
      'index.ts': "export * from './Card';",
      'Card.tsx': `
        import * as React from 'react';
        import { View } from 'react-native';
        const Badge = (props: any) => <View {...props} />;
        const Inner = (props: any) => <View {...props} />;
        export const Card = (props: any) => {
          const { title, ...rest } = props;
          const badgeProps = { testID: 'badge' };
          const keyCount = Object.keys(rest).length;
          return (
            <View testID="card-root">
              <Badge {...badgeProps} />
              <Inner testID="inner" accessibilityHint={String(keyCount)} {...rest} />
            </View>
          );
        };
      `,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(port, 'Card')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);

  const generatedCard = readFileSync(join(port.outDir, 'Card.svelte'), 'utf8');
  expect(generatedCard).not.toMatch(/<Badge[^>]*forwardAttachments/);

  const hostFile = compileHost(
    port.outDir,
    'CardHost.svelte',
    `<script>
      import { captureHost } from '@symbiote-native/svelte/native-view-bridge';
      import Card from './Card.svelte';
      let { onNode } = $props();
    </script>
    <Card title="hello" {@attach captureHost(onNode)} />`,
  );

  const { default: Host } = await import(/* @vite-ignore */ hostFile);
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const root = 91_316;
  const calls: Array<object | null> = [];

  mount(root, Host, {
    onNode: (node: object | null) => {
      calls.push(node);
    },
  });
  try {
    await tick();
    const inner = findByTestID(live, 'inner');
    expect(inner).toBeDefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBe(inner?.handle);
  } finally {
    unmount(root);
  }
  expect(calls).toHaveLength(2);
  expect(calls[1]).toBeNull();
});

it('attaches once to LegacyFlatList scroll host without duplicating onto unrelated or subset spreads', async () => {
  const port = portSource(
    'svelte-legacy-flat-list-no-dup-attach',
    {
      'index.ts': "export * from './GestureComponents';",
      'LegacyScrollView.tsx': `
        import React from 'react';
        import { ScrollView, View } from 'react-native';
        export const LegacyScrollView = ({ children, waitFor, ...rest }: any) => (
          <View testID="legacy-nodup-wrapper">
            <ScrollView {...rest}>
              {children}
            </ScrollView>
          </View>
        );
      `,
      'GestureComponents.tsx': `
        import * as React from 'react';
        import { FlatList as RNFlatList, View } from 'react-native';
        import { LegacyScrollView } from './LegacyScrollView';
        const Badge = (props: any) => <View {...props} />;
        const SubsetProbe = (props: any) => <View testID="subset-probe" {...props} />;
        export const LegacyFlatList = (props: any) => {
          const { waitFor, refreshControl, ...rest } = props;
          const badgeProps = { testID: 'unrelated-badge' };
          const flatListProps: Record<string, unknown> = {};
          const scrollViewProps: Record<string, unknown> = {};
          for (const [propName, value] of Object.entries(rest)) {
            if (propName === 'disallowInterruption') scrollViewProps[propName] = value;
            else flatListProps[propName] = value;
          }
          return (
            <View testID="legacy-outer">
              <Badge {...badgeProps} />
              <SubsetProbe {...scrollViewProps} />
              <RNFlatList
                {...flatListProps}
                renderScrollComponent={(scrollProps) => (
                  <LegacyScrollView
                    {...{
                      ...scrollProps,
                      ...scrollViewProps,
                    }}
                  />
                )}
                refreshControl={refreshControl}
              />
            </View>
          );
        };
      `,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(port, 'LegacyFlatList')).toBe('ported');
  expect(statusOf(port, 'LegacyScrollView')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);

  const generatedList = readFileSync(
    join(port.outDir, 'LegacyFlatList.svelte'),
    'utf8',
  );
  expect(generatedList).not.toMatch(/<Badge[^>]*forwardAttachments/);
  expect(generatedList).not.toMatch(/<SubsetProbe[^>]*forwardAttachments/);
  expect(generatedList).toMatch(/<RNFlatList[^>]*forwardAttachments/);

  const hostFile = compileHost(
    port.outDir,
    'LegacyNoDupHost.svelte',
    `<script>
      import { captureHost } from '@symbiote-native/svelte/native-view-bridge';
      import LegacyFlatList from './LegacyFlatList.svelte';
      let { onNode } = $props();
    </script>
    {#snippet row(info)}<text p={{ testID: 'row-' + info.item }}>{info.item}</text>{/snippet}
    <LegacyFlatList
      data={['alpha']}
      keyExtractor={(item) => item}
      item={row}
      {@attach captureHost(onNode)}
    />`,
  );

  const { default: Host } = await import(/* @vite-ignore */ hostFile);
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const root = 91_317;
  const calls: Array<object | null> = [];

  mount(root, Host, {
    onNode: (node: object | null) => {
      calls.push(node);
    },
  });
  try {
    await tick();
    const scroll = findScrollView(live);
    expect(scroll).toBeDefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBe(scroll?.handle);
  } finally {
    unmount(root);
  }
  expect(calls).toHaveLength(2);
  expect(calls[1]).toBeNull();
});
