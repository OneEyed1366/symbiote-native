import { Component, computed, input, signal } from '@angular/core';
import { SYMBIOTE_ELEMENTS } from '@symbiote-native/angular';
import {
  SafeAreaListener,
  SafeAreaView,
  SafeAreaConsumer,
  WithSafeAreaInsets,
  initialWindowMetrics,
  injectSafeAreaInsets,
  injectSafeAreaFrame,
  type Edge,
  type EdgeInsets,
  type Metrics,
  type Rect,
} from '../../scratch/generated/safe-area-context';
import {
  PackageChoice,
  PackagePanel,
  PackageCardHeader,
} from './package-panel';

const MODES = ['padding', 'margin'] as const;
const PRESETS: { name: string; label: string; edges: Edge[] }[] = [
  {
    name: 'all',
    label: 'All edges',
    edges: ['top', 'right', 'bottom', 'left'],
  },
  { name: 'vertical', label: 'Top + bottom', edges: ['top', 'bottom'] },
  { name: 'top', label: 'Top only', edges: ['top'] },
  { name: 'none', label: 'No edges', edges: [] },
];

function formatInsets(insets: EdgeInsets) {
  return `↑ ${insets.top}  → ${insets.right}  ↓ ${insets.bottom}  ← ${insets.left}`;
}
function formatFrame(frame: Rect) {
  return `${frame.x}, ${frame.y} · ${frame.width} × ${frame.height}`;
}
function formatMetrics({ frame, insets }: Metrics) {
  return `${formatInsets(insets)}\n${formatFrame(frame)}`;
}

@Component({
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `<text testID="safe-area-hoc-value" class="pkg-kv-value">{{
    value()
  }}</text>`,
})
class InsetsReadout {
  readonly insets = input.required<EdgeInsets>();
  readonly value = computed(() => formatInsets(this.insets()));
}

@Component({
  selector: 'SafeAreaContent',
  standalone: true,
  imports: [
    PackagePanel,
    PackageCardHeader,
    PackageChoice,
    SYMBIOTE_ELEMENTS,
    SafeAreaListener,
    SafeAreaView,
    SafeAreaConsumer,
    WithSafeAreaInsets,
  ],
  template: `
    <SafeAreaListener [style]="{ flex: 1 }" [onChange]="measure">
      <PackagePanel
        route="SafeAreaContext"
        title="Safe Area Context"
        body="Explore native views, injected insets, context and listener events with react-native-safe-area-context 5.11.1."
      >
        <view class="pkg-card">
          <PackageCardHeader
            eyebrow="INTERACTIVE STAGE"
            title="Native SafeAreaView"
            [pill]="mode()"
            pillTestID="inset-mode"
          />
          <text class="pkg-card-note"
            >Base padding is 8 pt. Padding mode adds safe-area insets inside the
            panel. Margin mode pushes it from the outer frame.</text
          >
          <view class="pkg-safe-stage">
            <SafeAreaView
              class="pkg-safe-panel"
              testID="safe-area-native-view"
              [mode]="mode()"
              [edges]="preset().edges"
            >
              <text class="pkg-safe-panel-title">Ported native content</text>
              <text class="pkg-safe-panel-copy" testID="safe-area-panel-mode"
                >{{ mode() }} · {{ preset().label.toLowerCase() }}</text
              >
            </SafeAreaView>
          </view>
          <view class="pkg-control-group">
            <text class="pkg-eyebrow">INSET MODE</text>
            <view class="pkg-actions">
              @for (item of modes; track item) {
                <PackageChoice
                  [label]="$first ? 'Padding' : 'Margin'"
                  testID="safe-area-mode-{{ item }}"
                  [selected]="mode() === item"
                  (choose)="mode.set(item)"
                />
              }
              <PackageChoice
                label="Switch inset mode"
                testID="toggle-mode"
                [selected]="false"
                (choose)="toggle()"
              />
            </view>
          </view>
          <view class="pkg-control-group">
            <text class="pkg-eyebrow">ACTIVE EDGES</text>
            <view class="pkg-actions">
              @for (item of presets; track item.name) {
                <PackageChoice
                  [label]="item.label"
                  testID="safe-area-edges-{{ item.name }}"
                  [selected]="preset() === item"
                  (choose)="preset.set(item)"
                />
              }
            </view>
          </view>
        </view>
        <view class="pkg-card">
          <view class="pkg-card-header-copy"
            ><text class="pkg-eyebrow">LIVE TELEMETRY</text
            ><text class="pkg-card-title">Injection & context</text></view
          >
          <text class="pkg-card-note"
            >Every row reads the nearest SafeAreaProvider through a different
            API.</text
          >
          <view class="pkg-kv-list">
            <view class="pkg-kv-row"
              ><text class="pkg-eyebrow">injectSafeAreaInsets</text
              ><text class="pkg-kv-value" testID="safe-area-insets-value">{{
                formatInsets(insets())
              }}</text></view
            >
            <view class="pkg-kv-row"
              ><text class="pkg-eyebrow">VERTICAL CORNER ADAPTATION</text
              ><text class="pkg-kv-value" testID="safe-area-vertical-value">{{
                formatInsets(vertical())
              }}</text></view
            >
            <view class="pkg-kv-row"
              ><text class="pkg-eyebrow">injectSafeAreaFrame</text
              ><text class="pkg-kv-value" testID="safe-area-frame-value">{{
                formatFrame(frame())
              }}</text></view
            >
            <view class="pkg-kv-row"
              ><text class="pkg-eyebrow">SafeAreaConsumer</text>
              <SafeAreaConsumer
                ><ng-template let-value
                  ><text
                    testID="safe-area-consumer-value"
                    class="pkg-kv-value"
                    >{{
                      value ? formatInsets(value) : 'No provider value'
                    }}</text
                  ></ng-template
                ></SafeAreaConsumer
              >
            </view>
            <view class="pkg-kv-row-last"
              ><text class="pkg-eyebrow">WithSafeAreaInsets</text
              ><WithSafeAreaInsets [component]="readout"
            /></view>
          </view>
        </view>
        <view class="pkg-card">
          <view class="pkg-card-header-copy"
            ><text class="pkg-eyebrow">BOOTSTRAP</text
            ><text class="pkg-card-title">Initial window metrics</text></view
          >
          <text class="pkg-card-note"
            >Passed synchronously to SafeAreaProvider so the first frame lays
            out without waiting for a native event.</text
          >
          <view class="pkg-kv-list"
            ><view class="pkg-kv-row-last"
              ><text class="pkg-eyebrow">INSETS & FRAME</text
              ><text class="pkg-kv-value" testID="safe-area-initial-metrics">{{
                initial
              }}</text></view
            ></view
          >
        </view>
        <view class="pkg-card">
          <PackageCardHeader
            eyebrow="ORIENTATION EVENTS"
            title="SafeAreaListener"
            color="#ffffff"
            pill="{{ count() }} native updates"
            pillTestID="safe-area-listener-count"
          />
          <text class="pkg-card-note"
            >Rotate the device or resize the simulator to emit a new native
            reading.</text
          >
          <view class="pkg-kv-list"
            ><view class="pkg-kv-row-last"
              ><text class="pkg-eyebrow">LATEST EVENT</text>
              <text class="pkg-kv-value" testID="orientation">{{
                orientation()
              }}</text>
              <text class="pkg-kv-value" testID="safe-area-latest-event">{{
                latest()
              }}</text>
            </view></view
          >
        </view>
      </PackagePanel>
    </SafeAreaListener>
  `,
})
export class SafeAreaContent {
  readonly modes = MODES;
  readonly mode = signal<(typeof MODES)[number]>(MODES[0]);
  readonly presets = PRESETS;
  readonly preset = signal(PRESETS[0]);
  readonly readout = InsetsReadout;
  readonly insets = injectSafeAreaInsets();
  readonly vertical = injectSafeAreaInsets({ cornerAdaptation: 'vertical' });
  readonly frame = injectSafeAreaFrame();
  readonly formatInsets = formatInsets;
  readonly formatFrame = formatFrame;
  readonly initial = initialWindowMetrics
    ? formatMetrics(initialWindowMetrics)
    : 'Native initial metrics unavailable';
  readonly count = signal(0);
  readonly orientation = signal('Measuring');
  readonly latest = signal('Waiting for the first native event');
  readonly measure = (metrics: Metrics) => {
    const { frame } = metrics;
    this.orientation.set(frame.width > frame.height ? 'Landscape' : 'Portrait');
    this.latest.set(formatMetrics(metrics));
    this.count.update(value => value + 1);
  };
  toggle() {
    this.mode.update(mode => (mode === MODES[0] ? MODES[1] : MODES[0]));
  }
}
