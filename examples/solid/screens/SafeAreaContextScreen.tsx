import { createSignal } from 'solid-js';
import { resolveClassName } from '@symbiote-native/engine';
import { ActionButton } from '../components/ActionButton';
import { StyleSheet } from '@symbiote-native/solid';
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
type IInsetMode = 'padding' | 'margin';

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
const INSET_MODES: IInsetMode[] = ['padding', 'margin'];

function useLiveReadings() {
  const insets = useSafeAreaInsets();
  const verticalInsets = useSafeAreaInsets({ cornerAdaptation: 'vertical' });
  const frame = useSafeAreaFrame();
  return {
    insetsText: () => formatInsets(insets()),
    verticalText: () => formatInsets(verticalInsets()),
    frameText: () => formatFrame(frame()),
  };
}

const HocInsetsReadout = withSafeAreaInsets((props: { insets: EdgeInsets }) => (
  <text testID="safe-area-hoc-value" class="pkg-kv-value">
    {formatInsets(props.insets)}
  </text>
));

type IChipOptions = {
  testID: string;
  label: string;
  selected: boolean;
  onPress: () => void;
};

function renderChip(options: IChipOptions) {
  return (
    <pressable
      testID={options.testID}
      class={
        options.selected
          ? 'choice-chip pkg-choice pkg-choice-selected'
          : 'choice-chip pkg-choice'
      }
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

function NativeViewCard() {
  const [presetName, setPreset] = createSignal<IEdgePresetName>('all');
  const [mode, setMode] = createSignal<IInsetMode>('padding');
  return (
    <view class="pkg-card">
      <view class="pkg-card-header">
        <view class="pkg-card-header-copy">
          <text class="pkg-eyebrow">INTERACTIVE STAGE</text>
          <text class="pkg-card-title">Native SafeAreaView</text>
        </view>
        <view class="pkg-pill">
          <text testID="inset-mode" class="pkg-pill-text" style={{ color: ACCENT }}>
            {mode()}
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
          edges={EDGE_PRESETS[presetName()].edges}
          mode={mode()}
          style={resolveClassName('pkg-safe-panel')}
        >
          <text class="pkg-safe-panel-title">Ported native content</text>
          <text testID="safe-area-panel-mode" class="pkg-safe-panel-copy">
            {`${mode()} · ${EDGE_PRESETS[presetName()].label.toLowerCase()}`}
          </text>
        </SafeAreaView>
      </view>
      <view class="pkg-control-group">
        <text class="pkg-eyebrow">INSET MODE</text>
        <view class="pkg-actions">
          {INSET_MODES.map(item =>
            renderChip({
              testID: `safe-area-mode-${item}`,
              label: INSET_MODE_LABELS[item],
              get selected() {
                return mode() === item;
              },
              onPress: () => {
                setMode(item);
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
              testID: `safe-area-edges-${name}`,
              label: EDGE_PRESETS[name].label,
              get selected() {
                return presetName() === name;
              },
              onPress: () => {
                setPreset(name);
              },
            }),
          )}
        </view>
      </view>
      <ActionButton
        title="Switch inset mode"
        color={ACCENT}
        testID="toggle-mode"
        onPress={() =>
          setMode(current => (current === 'margin' ? 'padding' : 'margin'))
        }
      />
    </view>
  );
}
function renderConsumerInsets(value: EdgeInsets | null) {
  return (
    <text testID="safe-area-consumer-value" class="pkg-kv-value">
      {value === null ? 'No provider value' : formatInsets(value)}
    </text>
  );
}

function ReadingsCard() {
  const readings = useLiveReadings();
  const frame = useSafeAreaFrame();
  return (
    <view class="pkg-card">
      <view class="pkg-card-header-copy">
        <text class="pkg-eyebrow">LIVE TELEMETRY</text>
        <text class="pkg-card-title">Hooks & context</text>
        <text class="pkg-card-note" testID="orientation">
          {frame().width > frame().height ? 'Landscape' : 'Portrait'}
        </text>
      </view>
      <text class="pkg-card-note">
        Every row reads the nearest SafeAreaProvider through a different API.
      </text>
      <view class="pkg-kv-list">
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">useSafeAreaInsets</text>
          <text testID="safe-area-insets-value" class="pkg-kv-value">
            {readings.insetsText()}
          </text>
        </view>
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">VERTICAL CORNER ADAPTATION</text>
          <text testID="safe-area-vertical-value" class="pkg-kv-value">
            {readings.verticalText()}
          </text>
        </view>
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">useSafeAreaFrame</text>
          <text testID="safe-area-frame-value" class="pkg-kv-value">
            {readings.frameText()}
          </text>
        </view>
        <view class="pkg-kv-row">
          <text class="pkg-eyebrow">SafeAreaConsumer</text>
          <SafeAreaConsumer>{renderConsumerInsets}</SafeAreaConsumer>
        </view>
        <view class="pkg-kv-row-last">
          <text class="pkg-eyebrow">withSafeAreaInsets</text>
          <HocInsetsReadout />
        </view>
      </view>
    </view>
  );
}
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

function SafeAreaContent() {
  const [updateCount, increment] = createSignal(0);
  const [latestEvent, setLatest] = createSignal(
    'Waiting for the first native event',
  );
  const onChange: SafeAreaListenerProps['onChange'] = ({ insets, frame }) => {
    increment(count => count + 1);
    setLatest(`${formatInsets(insets)}\n${formatFrame(frame)}`);
  };

  return (
    <SafeAreaListener onChange={onChange} style={styles.fill}>
      <scroll-view
        testID="safe-area-screen"
        class="screen"

        contentInsetAdjustmentBehavior="automatic"
      >
        <view class="scroll-content">
          <ScreenHero
            route={ROUTE_NAME.SafeAreaContext}
            title="Safe Area Context"
            body="Solid port of react-native-safe-area-context 5.11.1. Native views, hooks, context and listener."
          />
          <NativeViewCard />
          <ReadingsCard />
          <InitialMetricsCard />
          <ListenerCard count={updateCount()} latest={latestEvent()} />
        </view>
      </scroll-view>
    </SafeAreaListener>
  );
}
export function SafeAreaContextScreen() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics} style={styles.fill}>
      <SafeAreaContent />
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
