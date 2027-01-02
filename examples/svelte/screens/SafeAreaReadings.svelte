<script lang="ts">
  import {
    SafeAreaView,
    SafeAreaListener,
    SafeAreaConsumer,
    initialWindowMetrics,
    useSafeAreaFrame,
    useSafeAreaInsets,
    withSafeAreaInsets,
    type Rect,
    type Metrics,
  } from '@symbiote-native/safe-area-context/svelte';
  import PackagePanel from './PackagePanel.svelte';
  import PackageCardHeader from './PackageCardHeader.svelte';
  import PackageChip from './PackageChip.svelte';
  import InsetReadout, { formatInsets } from './InsetReadout.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const HocInsets = withSafeAreaInsets(InsetReadout);
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const vertical = useSafeAreaInsets({ cornerAdaptation: 'vertical' });
  const modes = ['padding', 'margin'] as const;
  const presets = [
    {
      key: 'all',
      label: 'All edges',
      edges: ['top', 'right', 'bottom', 'left'],
    },
    { key: 'vertical', label: 'Top + bottom', edges: ['top', 'bottom'] },
    { key: 'top', label: 'Top only', edges: ['top'] },
    { key: 'none', label: 'No edges', edges: [] },
  ] as const;
  let preset = $state.raw<(typeof presets)[number]>(presets[0]);
  let mode = $state<(typeof modes)[number]>(modes[0]);
  let count = $state(0);
  let latest = $state('Waiting for the first native event');
  function formatFrame(value: Rect) {
    return `${value.x}, ${value.y} · ${value.width} × ${value.height}`;
  }
  function formatMetrics(value: Metrics) {
    return `${formatInsets(value.insets)}\n${formatFrame(value.frame)}`;
  }
  function onChange(value: Metrics) {
    count++;
    latest = formatMetrics(value);
  }
</script>

{#snippet reading(label: string, testID: string, value: string, isLast = false)}
  <view class={isLast ? 'pkg-kv-row-last' : 'pkg-kv-row'}>
    <text class="pkg-eyebrow">{label}</text>
    <text {testID} class="pkg-kv-value">{value}</text>
  </view>
{/snippet}

<SafeAreaListener {onChange} style={{ flex: 1 }}>
  <PackagePanel
    testID="safe-area-screen"
    route={ROUTE_NAME.SafeAreaContext}
    title="Safe Area Context"
    body="Explore native safe areas, hooks, context and listener updates in Svelte."
  >
    <view class="pkg-card">
      <PackageCardHeader
        eyebrow="INTERACTIVE STAGE"
        title="Native SafeAreaView"
        pillText={mode.toUpperCase()}
        pillColor={LINE_COLOR.presentation}
      />
      <text class="pkg-card-note">
        Base padding is 8 pt. Padding mode adds safe-area insets inside the
        panel. Margin mode pushes it from the outer frame.
      </text>
      <view class="pkg-safe-stage">
        <SafeAreaView
          testID="safe-area-native-view"
          {mode}
          edges={preset.edges}
          class="pkg-safe-panel"
        >
          <text class="pkg-safe-panel-title">Ported native content</text>
          <view testID="safe-area-panel-mode" style={{ flexDirection: 'row' }}>
            <text testID="inset-mode" class="pkg-safe-panel-copy">{mode}</text>
            <text class="pkg-safe-panel-copy">{` · ${preset.label.toLowerCase()}`}</text>
          </view>
        </SafeAreaView>
      </view>
      <view class="pkg-control-group">
        <text class="pkg-eyebrow">INSET MODE</text>
        <view class="pkg-actions">
          {#each modes as item (item)}
            <PackageChip
              testID={`safe-area-mode-${item}`}
              label={item === modes[0] ? 'Padding' : 'Margin'}
              isSelected={mode === item}
              onPress={() => (mode = item)}
            />
          {/each}
          <PackageChip
            testID="toggle-mode"
            label="Switch mode"
            isSelected={false}
            onPress={() => (mode = mode === modes[0] ? modes[1] : modes[0])}
          />
        </view>
      </view>
      <view class="pkg-control-group">
        <text class="pkg-eyebrow">ACTIVE EDGES</text>
        <view class="pkg-actions">
          {#each presets as item (item.key)}
            <PackageChip
              testID={`safe-area-edges-${item.key}`}
              label={item.label}
              isSelected={preset === item}
              onPress={() => (preset = item)}
            />
          {/each}
        </view>
      </view>
    </view>
    <view class="pkg-card">
      <PackageCardHeader
        eyebrow="LIVE TELEMETRY"
        title="Hooks & context"
        pillText={frame.current.width > frame.current.height
          ? 'Landscape'
          : 'Portrait'}
        pillTestID="orientation"
        pillColor={LINE_COLOR.structure}
      />
      <text class="pkg-card-note">
        Every row reads the nearest SafeAreaProvider through a different API.
      </text>
      <view class="pkg-kv-list">
        {@render reading(
          'useSafeAreaInsets',
          'safe-area-insets-value',
          formatInsets(insets.current),
        )}
        {@render reading(
          'VERTICAL CORNER ADAPTATION',
          'safe-area-vertical-value',
          formatInsets(vertical.current),
        )}
        {@render reading(
          'useSafeAreaFrame',
          'safe-area-frame-value',
          formatFrame(frame.current),
        )}
        <SafeAreaConsumer>
          {#snippet children(value)}
            {@render reading(
              'SafeAreaConsumer',
              'safe-area-consumer-value',
              value ? formatInsets(value) : 'No provider value',
            )}
          {/snippet}
        </SafeAreaConsumer>
        <view class="pkg-kv-row-last">
          <text class="pkg-eyebrow">withSafeAreaInsets</text>
          <HocInsets />
        </view>
      </view>
    </view>
    <view class="pkg-card">
      <view class="pkg-card-header-copy">
        <text class="pkg-eyebrow">BOOTSTRAP</text>
        <text class="pkg-card-title">Initial window metrics</text>
      </view>
      <text class="pkg-card-note">
        Passed synchronously to SafeAreaProvider so the first frame lays out
        without waiting for a native event.
      </text>
      <view class="pkg-kv-list">
        {@render reading(
          'INSETS & FRAME',
          'safe-area-initial-metrics',
          initialWindowMetrics
            ? formatMetrics(initialWindowMetrics)
            : 'Native initial metrics unavailable',
          true,
        )}
      </view>
    </view>
    <view class="pkg-card">
      <PackageCardHeader
        eyebrow="ORIENTATION EVENTS"
        title="SafeAreaListener"
        pillText={`${count} native updates`}
        pillTestID="safe-area-listener-count"
      />
      <text class="pkg-card-note">
        Rotate the device or resize the simulator to emit a new native reading.
      </text>
      <view class="pkg-kv-list">
        {@render reading(
          'LATEST EVENT',
          'safe-area-latest-event',
          latest,
          true,
        )}
      </view>
    </view>
  </PackagePanel>
</SafeAreaListener>
