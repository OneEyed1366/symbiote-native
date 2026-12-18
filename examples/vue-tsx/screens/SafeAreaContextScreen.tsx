import { computed, defineComponent, h, ref } from 'vue';
import { StyleSheet } from '@symbiote-native/vue';
import {
  SafeAreaConsumer,
  SafeAreaListener,
  SafeAreaProvider,
  SafeAreaView,
  initialWindowMetrics,
  useSafeAreaFrame,
  useSafeAreaInsets,
  withSafeAreaInsets,
} from '../scratch/generated/safe-area-context';
import type {
  Edge,
  EdgeInsets,
  Rect,
  SafeAreaListenerProps,
} from '../scratch/generated/safe-area-context';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const ACCENT = LINE_COLOR[NAV_LINE.Presentation];
const SELECTED_TEXT = '#0b1622';

function formatInsets(insets: EdgeInsets): string {
  return `↑ ${insets.top}  → ${insets.right}  ↓ ${insets.bottom}  ← ${insets.left}`;
}

function formatFrame(frame: Rect): string {
  return `${frame.x}, ${frame.y} · ${frame.width} × ${frame.height}`;
}

type IEdgePresetName = 'all' | 'vertical' | 'top' | 'none';
const INSET_MODES = ['padding', 'margin'] as const;
type IInsetMode = (typeof INSET_MODES)[number];

type IEdgePreset = {
  label: string;
  edges: Edge[];
};

const EDGE_PRESETS: Record<IEdgePresetName, IEdgePreset> = {
  all: { label: 'All edges', edges: ['top', 'right', 'bottom', 'left'] },
  vertical: { label: 'Top + bottom', edges: ['top', 'bottom'] },
  top: { label: 'Top only', edges: ['top'] },
  none: { label: 'No edges', edges: [] },
};

const INSET_MODE_LABELS: Record<IInsetMode, string> = {
  padding: 'Padding',
  margin: 'Margin',
};

const EDGE_PRESET_NAMES: IEdgePresetName[] = ['all', 'vertical', 'top', 'none'];


function useLiveReadings() {
  const insets = useSafeAreaInsets();
  const verticalInsets = useSafeAreaInsets({ cornerAdaptation: 'vertical' });
  const frame = useSafeAreaFrame();
  return {
    insetsText: computed(() => formatInsets(insets.value)),
    verticalText: computed(() => formatInsets(verticalInsets.value)),
    frameText: computed(() => formatFrame(frame.value)),
  };
}

const HocInsetsReadout = withSafeAreaInsets(
  defineComponent<{ insets: EdgeInsets }>(
    props => () => (
      <text testID="safe-area-hoc-value" class="pkg-kv-value">
        {formatInsets(props.insets)}
      </text>
    ),
    { name: 'HocInsetsReadout', props: ['insets'] },
  ),
);

type IChipOptions = {
  key: string;
  testID: string;
  label: string;
  selected: boolean;
  onPress: () => void;
};

function renderChip(options: IChipOptions) {
  return (
    <pressable
      key={options.key}
      testID={options.testID}
      class={options.selected ? 'choice-chip pkg-choice pkg-choice-selected' : 'choice-chip pkg-choice'}
      onPress={options.onPress}
    >
      <text
        class="choice-chip-text"
        style={{ color: options.selected ? SELECTED_TEXT : ACCENT }}
      >
        {options.label}
      </text>
    </pressable>
  );
}

const NativeViewCard = defineComponent(() => {
  const presetName = ref<IEdgePresetName>(EDGE_PRESET_NAMES[0]);
  const mode = ref<IInsetMode>(INSET_MODES[0]);

  return () => {
    return (
      <view class="pkg-card">
        <view class="pkg-card-header">
          <view class="pkg-card-header-copy">
            <text class="pkg-eyebrow">INTERACTIVE STAGE</text>
            <text class="pkg-card-title">Native SafeAreaView</text>
          </view>
          <view class="pkg-pill">
            <text class="pkg-pill-text" style={{ color: ACCENT }}>
              {mode.value.toUpperCase()}
            </text>
          </view>
        </view>
        <text class="pkg-card-note">
          Base padding is 8 pt. Padding mode adds safe-area insets inside the
          panel; margin mode pushes it from the outer frame.
        </text>
        <view class="pkg-safe-stage">
          <SafeAreaView
            testID="safe-area-native-view"
            edges={EDGE_PRESETS[presetName.value].edges}
            mode={mode.value}
            class="pkg-safe-panel"
          >
            <text class="pkg-safe-panel-title">Ported native content</text>
            <text testID="safe-area-panel-mode" class="pkg-safe-panel-copy">
              {`${mode.value} · ${EDGE_PRESETS[presetName.value].label.toLowerCase()}`}
            </text>
          </SafeAreaView>
        </view>
        <view class="pkg-control-group">
          <text class="pkg-eyebrow">INSET MODE</text>
          <view class="pkg-actions">
            {INSET_MODES.map(item =>
              renderChip({
                key: item,
                testID: `safe-area-mode-${item}`,
                label: INSET_MODE_LABELS[item],
                selected: mode.value === item,
                onPress: () => {
                  mode.value = item;
                },
              }),
            )}
          </view>
        </view>
        <view class="pkg-control-group">
          <text class="pkg-eyebrow">ACTIVE EDGES</text>
          <view class="pkg-actions">
            {EDGE_PRESET_NAMES.map(name =>
              renderChip({
                key: name,
                testID: `safe-area-edges-${name}`,
                label: EDGE_PRESETS[name].label,
                selected: presetName.value === name,
                onPress: () => {
                  presetName.value = name;
                },
              }),
            )}
          </view>
        </view>
      </view>
    );
  };
});

function renderConsumerInsets(value: EdgeInsets | null) {
  return (
    <text testID="safe-area-consumer-value" class="pkg-kv-value">
      {value === null ? 'No provider value' : formatInsets(value)}
    </text>
  );
}

const ReadingsCard = defineComponent(() => {
  const readings = useLiveReadings();
  return () => (
    <view class="pkg-card">
      <view class="pkg-card-header-copy">
        <text class="pkg-eyebrow">LIVE TELEMETRY</text>
        <text class="pkg-card-title">Hooks & context</text>
      </view>
      <text class="pkg-card-note">
        Every row reads the nearest SafeAreaProvider through a different API.
      </text>
      <view class="pkg-kv-list">
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">useSafeAreaInsets</text>
          <text testID="safe-area-insets-value" class="pkg-kv-value">
            {readings.insetsText.value}
          </text>
        </view>
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">VERTICAL CORNER ADAPTATION</text>
          <text testID="safe-area-vertical-value" class="pkg-kv-value">
            {readings.verticalText.value}
          </text>
        </view>
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">useSafeAreaFrame</text>
          <text testID="safe-area-frame-value" class="pkg-kv-value">
            {readings.frameText.value}
          </text>
        </view>
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">SafeAreaConsumer</text>
          {h(SafeAreaConsumer, null, { default: renderConsumerInsets })}
        </view>
        <view class="pkg-kv-row-last">
          <text class="pkg-eyebrow">withSafeAreaInsets</text>
          {h(HocInsetsReadout)}
        </view>
      </view>
    </view>
  );
});

function InitialMetricsCard() {
  return (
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
        <view class="pkg-kv-row-last">
          <text class="pkg-eyebrow">INSETS & FRAME</text>
          <text testID="safe-area-initial-metrics" class="pkg-kv-value">
            {initialWindowMetrics === null
              ? 'Native initial metrics unavailable'
              : `${formatInsets(initialWindowMetrics.insets)}\n${formatFrame(initialWindowMetrics.frame)}`}
          </text>
        </view>
      </view>
    </view>
  );
}

function ListenerCard(props: { count: number; latest: string }) {
  return (
    <view class="pkg-card">
      <view class="pkg-card-header">
        <view class="pkg-card-header-copy">
          <text class="pkg-eyebrow">ORIENTATION EVENTS</text>
          <text class="pkg-card-title">SafeAreaListener</text>
        </view>
        <view class="pkg-pill">
          <text testID="safe-area-listener-count" class="pkg-pill-text">
            {`${props.count} native updates`}
          </text>
        </view>
      </view>
      <text class="pkg-card-note">
        Rotate the device or resize the simulator to emit a new native reading.
      </text>
      <view class="pkg-kv-list">
        <view class="pkg-kv-row-last">
          <text class="pkg-eyebrow">LATEST EVENT</text>
          <text testID="safe-area-latest-event" class="pkg-kv-value">
            {props.latest}
          </text>
        </view>
      </view>
    </view>
  );
}

const SafeAreaContent = defineComponent(() => {
  const updateCount = ref(0);
  const latestEvent = ref('Waiting for the first native event');
  const onChange: SafeAreaListenerProps['onChange'] = ({ insets, frame }) => {
    updateCount.value += 1;
    latestEvent.value = `${formatInsets(insets)}\n${formatFrame(frame)}`;
  };

  return () => (
    <SafeAreaListener onChange={onChange} style={styles.fill}>
      <scroll-view
        testID="safe-area-screen"
        class="screen"
        contentContainerStyle="scroll-content"
        contentInsetAdjustmentBehavior="automatic"
      >
        <ScreenHero
          route={ROUTE_NAME.SafeAreaContext}
          title="Safe Area Context"
          body="Mechanical vue-tsx port of react-native-safe-area-context 5.11.1. Native views, hooks, context and listener."
        />
        <NativeViewCard />
        <ReadingsCard />
        <InitialMetricsCard />
        <ListenerCard count={updateCount.value} latest={latestEvent.value} />
      </scroll-view>
    </SafeAreaListener>
  );
});

export const SafeAreaContextScreen = defineComponent(() => {
  return () => (
    <SafeAreaProvider initialMetrics={initialWindowMetrics} style={styles.fill}>
      <SafeAreaContent />
    </SafeAreaProvider>
  );
});

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
