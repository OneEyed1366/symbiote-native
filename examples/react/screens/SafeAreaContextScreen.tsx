import { useState } from 'react';
import { StyleSheet } from '@symbiote-native/react';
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

const HocInsetsReadout = withSafeAreaInsets(function InsetsReadout({
  insets,
}: {
  insets: EdgeInsets;
}) {
  return (
    <text testID="safe-area-hoc-value" className="pkg-kv-value">
      {formatInsets(insets)}
    </text>
  );
});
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
      className="choice-chip"
      onPress={options.onPress}
      style={{
        borderColor: ACCENT,
        backgroundColor: options.selected ? ACCENT : 'transparent',
      }}
    >
      <text
        className="choice-chip-text"
        style={{ color: options.selected ? SELECTED_TEXT : ACCENT }}
      >
        {options.label}
      </text>
    </pressable>
  );
}

function NativeViewCard() {
  const [presetName, setPresetName] = useState<IEdgePresetName>(
    EDGE_PRESET_NAMES[0],
  );
  const [mode, setMode] = useState<IInsetMode>(INSET_MODES[0]);
  return (
    <view className="pkg-card">
      <view className="pkg-card-header">
        <view className="pkg-card-header-copy">
          <text className="pkg-eyebrow">INTERACTIVE STAGE</text>
          <text className="pkg-card-title">Native SafeAreaView</text>
        </view>
        <pressable
          className="pkg-pill"
          testID="toggle-mode"
          accessibilityLabel="Switch inset mode"
          onPress={() =>
            setMode(current =>
              current === INSET_MODES[0] ? INSET_MODES[1] : INSET_MODES[0],
            )
          }
        >
          <text
            testID="inset-mode"
            className="pkg-pill-text"
            style={{ color: ACCENT }}
          >
            {mode}
          </text>
        </pressable>
      </view>
      <text className="pkg-card-note">
        Base padding is 8 pt. Padding mode adds safe-area insets inside the
        panel; margin mode pushes it from the outer frame.
      </text>
      <view className="pkg-safe-stage">
        <SafeAreaView
          testID="safe-area-native-view"
          edges={EDGE_PRESETS[presetName].edges}
          mode={mode}
          style={styles.panel}
        >
          <text className="pkg-safe-panel-title">Ported native content</text>
          <text testID="safe-area-panel-mode" className="pkg-safe-panel-copy">
            {`${mode} · ${EDGE_PRESETS[presetName].label.toLowerCase()}`}
          </text>
        </SafeAreaView>
      </view>
      <view className="pkg-control-group">
        <text className="pkg-eyebrow">INSET MODE</text>
        <view className="pkg-actions">
          {INSET_MODES.map(item =>
            renderChip({
              key: item,
              testID: `safe-area-mode-${item}`,
              label: INSET_MODE_LABELS[item],
              selected: mode === item,
              onPress: () => {
                setMode(item);
              },
            }),
          )}
        </view>
      </view>
      <view className="pkg-control-group">
        <text className="pkg-eyebrow">ACTIVE EDGES</text>
        <view className="pkg-actions">
          {EDGE_PRESET_NAMES.map(name =>
            renderChip({
              key: name,
              testID: `safe-area-edges-${name}`,
              label: EDGE_PRESETS[name].label,
              selected: presetName === name,
              onPress: () => {
                setPresetName(name);
              },
            }),
          )}
        </view>
      </view>
    </view>
  );
}

function renderConsumerInsets(value: EdgeInsets | null) {
  return (
    <text testID="safe-area-consumer-value" className="pkg-kv-value">
      {value === null ? 'No provider value' : formatInsets(value)}
    </text>
  );
}

function ReadingsCard() {
  const insets = useSafeAreaInsets();
  const vertical = useSafeAreaInsets({ cornerAdaptation: 'vertical' });
  const frame = useSafeAreaFrame();
  return (
    <view className="pkg-card">
      <view className="pkg-card-header-copy">
        <text className="pkg-eyebrow">LIVE TELEMETRY</text>
        <text className="pkg-card-title">Hooks & context</text>
        <text className="pkg-kv-value" testID="orientation">
          {frame.width > frame.height ? 'Landscape' : 'Portrait'}
        </text>
      </view>
      <text className="pkg-card-note">
        Every row reads the nearest SafeAreaProvider through a different API.
      </text>
      <view className="pkg-kv-list">
        <view className="pkg-kv-row">
          <text className="pkg-eyebrow">useSafeAreaInsets</text>
          <text testID="safe-area-insets-value" className="pkg-kv-value">
            {formatInsets(insets)}
          </text>
        </view>
        <view className="pkg-kv-row">
          <text className="pkg-eyebrow">VERTICAL CORNER ADAPTATION</text>
          <text testID="safe-area-vertical-value" className="pkg-kv-value">
            {formatInsets(vertical)}
          </text>
        </view>
        <view className="pkg-kv-row">
          <text className="pkg-eyebrow">useSafeAreaFrame</text>
          <text testID="safe-area-frame-value" className="pkg-kv-value">
            {formatFrame(frame)}
          </text>
        </view>
        <view className="pkg-kv-row">
          <text className="pkg-eyebrow">SafeAreaConsumer</text>
          <SafeAreaConsumer>
            {insetsValue => renderConsumerInsets(insetsValue)}
          </SafeAreaConsumer>
        </view>
        <view className="pkg-kv-row-last">
          <text className="pkg-eyebrow">withSafeAreaInsets</text>
          <HocInsetsReadout />
        </view>
      </view>
    </view>
  );
}

function InitialMetricsCard() {
  return (
    <view className="pkg-card">
      <view className="pkg-card-header-copy">
        <text className="pkg-eyebrow">BOOTSTRAP</text>
        <text className="pkg-card-title">Initial window metrics</text>
      </view>
      <text className="pkg-card-note">
        Passed synchronously to SafeAreaProvider so the first frame lays out
        without waiting for a native event.
      </text>
      <view className="pkg-kv-list">
        <view className="pkg-kv-row-last">
          <text className="pkg-eyebrow">INSETS & FRAME</text>
          <text testID="safe-area-initial-metrics" className="pkg-kv-value">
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
    <view className="pkg-card">
      <view className="pkg-card-header">
        <view className="pkg-card-header-copy">
          <text className="pkg-eyebrow">ORIENTATION EVENTS</text>
          <text className="pkg-card-title">SafeAreaListener</text>
        </view>
        <view className="pkg-pill">
          <text testID="safe-area-listener-count" className="pkg-pill-text">
            {`${props.count} native updates`}
          </text>
        </view>
      </view>
      <text className="pkg-card-note">
        Rotate the device or resize the simulator to emit a new native reading.
      </text>
      <view className="pkg-kv-list">
        <view className="pkg-kv-row-last">
          <text className="pkg-eyebrow">LATEST EVENT</text>
          <text testID="safe-area-latest-event" className="pkg-kv-value">
            {props.latest}
          </text>
        </view>
      </view>
    </view>
  );
}

function SafeAreaContent() {
  const [updateCount, setCount] = useState(0);
  const [latestEvent, setLatest] = useState(
    'Waiting for the first native event',
  );
  const onChange: SafeAreaListenerProps['onChange'] = ({ insets, frame }) => {
    setCount(count => count + 1);
    setLatest(`${formatInsets(insets)}\n${formatFrame(frame)}`);
  };

  return (
    <SafeAreaListener onChange={onChange} style={styles.fill}>
      <scroll-view
        testID="safe-area-screen"
        className="screen"
        contentContainerStyle="scroll-content"
        contentInsetAdjustmentBehavior="automatic"
      >
        <ScreenHero
          route={ROUTE_NAME.SafeAreaContext}
          title="Safe Area Context"
          body="React port of react-native-safe-area-context 5.11.1. Native views, hooks, context and listener."
        />
        <NativeViewCard />
        <ReadingsCard />
        <InitialMetricsCard />
        <ListenerCard count={updateCount} latest={latestEvent} />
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
  panel: {
    padding: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: ACCENT,
    backgroundColor: '#142f47',
    gap: 4,
  },
  fill: {
    flex: 1,
  },
});
