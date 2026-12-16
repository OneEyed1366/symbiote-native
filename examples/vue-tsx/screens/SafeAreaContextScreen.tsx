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
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { ROUTE_NAME } from '../routes';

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

const EDGE_PRESET_NAMES: IEdgePresetName[] = ['all', 'vertical', 'top', 'none'];
const INSET_MODES: IInsetMode[] = ['padding', 'margin'];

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
      <text testID="safe-area-hoc-value" class="info-text">
        {formatInsets(props.insets)}
      </text>
    ),
    { name: 'HocInsetsReadout', props: ['insets'] },
  ),
);

const NativeViewCard = defineComponent(() => {
  const presetName = ref<IEdgePresetName>('all');
  const mode = ref<IInsetMode>('padding');

  return () => {
    const preset = EDGE_PRESETS[presetName.value];
    return (
      <view class="log-card">
        <text class="hero-title">Native SafeAreaView</text>
        <text class="note-text">
          Base padding is 8. Padding mode adds insets inside; margin mode adds
          them outside.
        </text>
        <view style={styles.stage}>
          <SafeAreaView
            testID="safe-area-native-view"
            edges={preset.edges}
            mode={mode.value}
            style={styles.safePanel}
          >
            <text style={styles.panelTitle}>Ported native content</text>
            <text testID="safe-area-panel-mode" style={styles.panelCopy}>
              {`${mode.value} · ${preset.label.toLowerCase()}`}
            </text>
          </SafeAreaView>
        </view>
        <text class="section-label">Mode</text>
        <view style={styles.actions}>
          {INSET_MODES.map(item => (
            <ActionButton
              key={item}
              testID={`safe-area-mode-${item}`}
              title={mode.value === item ? `✓ ${item}` : item}
              color="#5ec8f2"
              onPress={() => {
                mode.value = item;
              }}
            />
          ))}
        </view>
        <text class="section-label">Edges</text>
        <view style={styles.actions}>
          {EDGE_PRESET_NAMES.map(name => (
            <ActionButton
              key={name}
              testID={`safe-area-edges-${name}`}
              title={
                presetName.value === name
                  ? `✓ ${EDGE_PRESETS[name].label}`
                  : EDGE_PRESETS[name].label
              }
              color="#5ec8f2"
              onPress={() => {
                presetName.value = name;
              }}
            />
          ))}
        </view>
      </view>
    );
  };
});

function renderConsumerInsets(value: EdgeInsets | null) {
  return (
    <text testID="safe-area-consumer-value" class="info-text">
      {value === null ? 'No provider value' : formatInsets(value)}
    </text>
  );
}

const ReadingsCard = defineComponent(() => {
  const readings = useLiveReadings();
  return () => (
    <view class="log-card">
      <text class="hero-title">Hooks and context</text>
      <text class="note-text">
        All rows read the same nearest provider through different APIs.
      </text>
      <text class="section-label">useSafeAreaInsets</text>
      <text testID="safe-area-insets-value" class="info-text">
        {readings.insetsText.value}
      </text>
      <text class="section-label">Vertical corner adaptation</text>
      <text testID="safe-area-vertical-value" class="info-text">
        {readings.verticalText.value}
      </text>
      <text class="section-label">useSafeAreaFrame</text>
      <text testID="safe-area-frame-value" class="info-text">
        {readings.frameText.value}
      </text>
      <text class="section-label">SafeAreaConsumer</text>
      {h(SafeAreaConsumer, null, { default: renderConsumerInsets })}
      <text class="section-label">withSafeAreaInsets</text>
      {h(HocInsetsReadout)}
    </view>
  );
});

function InitialMetricsCard() {
  return (
    <view class="log-card">
      <text class="hero-title">Initial metrics</text>
      <text class="note-text">
        The root provider receives initialWindowMetrics, so children can paint
        before the first native event.
      </text>
      <text testID="safe-area-initial-metrics" class="info-text">
        {initialWindowMetrics === null
          ? 'Native initial metrics unavailable'
          : `${formatInsets(initialWindowMetrics.insets)}\n${formatFrame(initialWindowMetrics.frame)}`}
      </text>
    </view>
  );
}

function ListenerCard(props: { count: number; latest: string }) {
  return (
    <view class="log-card">
      <text class="hero-title">SafeAreaListener</text>
      <text class="note-text">
        Rotate the device or resize the simulator to trigger a new native
        reading.
      </text>
      <text
        testID="safe-area-listener-count"
        class="info-text"
      >{`${props.count} native updates`}</text>
      <text class="section-label">Latest event</text>
      <text testID="safe-area-latest-event" class="info-text">
        {props.latest}
      </text>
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
          body="Mechanical vue-tsx port of react-native-safe-area-context 5.11.1. Native views, hooks, context and listener are generated without hand adaptation."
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
  stage: {
    marginTop: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#09111b',
    borderWidth: 1,
    borderColor: '#2b3b4d',
  },
  safePanel: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#152b3d',
    borderWidth: 1,
    borderColor: '#5ec8f2',
  },
  panelTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  panelCopy: {
    marginTop: 4,
    color: '#a9c3d6',
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
});
