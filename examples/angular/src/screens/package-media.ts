import { Component, computed, signal } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { SYMBIOTE_ELEMENTS } from '@symbiote-native/angular';
import LottieView from '../../scratch/generated/lottie';
import { WebViewComponent } from '../../scratch/generated/webview/WebView.ios';
import Svg from '../../scratch/generated/svg/elements/Svg';
import Circle from '../../scratch/generated/svg/elements/Circle';
import Line from '../../scratch/generated/svg/elements/Line';
import { drawData } from '../../scratch/generated/svg/ported-component';
import { createIconSet } from '../../scratch/generated/icons';
import { LINE_COLOR } from '../navigation-lines';
import { ANIMATION } from './package-animation';
import { buildLocalPage } from './package-page';
import {
  accent,
  PackageCardHeader,
  PackagePanel,
  PANEL_IMPORTS,
} from './package-panel';

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, LottieView],
  template: `
    <PackagePanel
      route="Lottie"
      title="Lottie"
      body="Replay the native vector pass. Each completed cycle increments the counter."
    >
      <view class="pkg-card">
        <PackageCardHeader
          eyebrow="VECTOR PLAYBACK"
          title="30 fps composition"
          pill="Finished {{ plays() }}"
          pillTestID="plays"
        />
        <view class="pkg-lottie-stage">
          <LottieView
            #player
            class="pkg-lottie-canvas"
            [source]="animation"
            [autoPlay]="true"
            [loop]="false"
            [onAnimationFinish]="finish"
          />
        </view>
        <ActionButton
          [color]="color"
          title="Replay"
          testID="replay"
          (press)="player.play()"
        />
      </view>
    </PackagePanel>
  `,
})
export class AnimationScreen {
  readonly color = accent;
  readonly plays = signal(0);
  readonly finish = (cancelled: boolean) => {
    if (!cancelled) this.plays.update(n => n + 1);
  };
  readonly animation = ANIMATION;
}

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, WebViewComponent],
  template: `
    <PackagePanel
      route="WebView"
      title="WebView"
      body="Load a styled local document and verify the postMessage payload it sends back."
    >
      <view class="pkg-card">
        <PackageCardHeader
          eyebrow="BRIDGE CHANNEL"
          title="postMessage roundtrip"
          pill="LOCAL HTML"
          [color]="color"
        />
        <view class="pkg-metric-tile">
          <text class="pkg-eyebrow">RECEIVED PAYLOAD</text>
          <text testID="message" class="pkg-metric-value">{{ message() }}</text>
        </view>
        <view class="pkg-stage-flush">
          <view class="pkg-browser-bar">
            <view class="pkg-browser-dot" />
            <text class="pkg-browser-url"
              >about:srcdoc · page-{{ index() + 1 }}</text
            >
          </view>
          <view class="pkg-webview-frame">
            <WebViewComponent
              [style]="surface"
              [containerStyle]="surface"
              [source]="pages[index()]"
              [originWhitelist]="['*']"
              [onMessage]="receive"
            />
          </view>
        </view>
        <ActionButton
          [color]="color"
          title="Next page"
          testID="next-page"
          (press)="index.set(1 - index())"
        />
      </view>
    </PackagePanel>
  `,
})
export class BrowserScreen {
  readonly color = LINE_COLOR.structure;
  readonly surface = { backgroundColor: '#09131f' };
  readonly index = signal(0);
  readonly message = signal('Waiting');
  readonly receive = ({ nativeEvent }: { nativeEvent: { data: string } }) =>
    this.message.set(nativeEvent.data);
  readonly pages = [1, 2].map(buildLocalPage);
}

@Component({
  standalone: true,
  imports: [PackagePanel, PackageCardHeader, SYMBIOTE_ELEMENTS, Svg],
  template: `
    <PackagePanel
      route="Svg"
      title="SVG"
      body="Tap the target to toggle its vector fill and inner ring."
    >
      <view class="pkg-card">
        <PackageCardHeader
          eyebrow="INTERACTIVE CANVAS"
          title="Vector target"
          pill="Taps {{ taps() }}"
          pillTestID="presses"
          [color]="fill()"
        />
        <view class="pkg-svg-stage"><Svg [forwardedProps]="drawing()" /></view>
        <view class="pkg-swatch-row">
          <view class="pkg-swatch-dot" [style]="{ backgroundColor: fill() }" />
          <text class="pkg-card-note">Active fill {{ fill() }}</text>
        </view>
      </view>
    </PackagePanel>
  `,
})
export class DrawingScreen {
  readonly taps = signal(0);
  readonly fill = computed(() =>
    this.taps() % 2 ? accent : LINE_COLOR.styling,
  );
  readonly tap = () => this.taps.update(n => n + 1);
  readonly drawing = computed(() => {
    const center = { cx: 100, cy: 100 };
    const grid = '#1a2f4a';
    const ring = this.taps() % 2 ? LINE_COLOR.styling : accent;
    return {
      width: 200,
      height: 200,
      viewBox: '0 0 200 200',
      testID: 'drawing',
      children: [
        drawData({
          type: Circle,
          props: {
            ...center,
            r: 92,
            fill: 'none',
            stroke: '#1e3552',
            strokeWidth: 1.5,
            strokeDasharray: '6 6',
          },
        }),
        drawData({
          type: Line,
          props: { x1: 100, y1: 8, x2: 100, y2: 192, stroke: grid },
        }),
        drawData({
          type: Line,
          props: { x1: 8, y1: 100, x2: 192, y2: 100, stroke: grid },
        }),
        drawData({
          type: Circle,
          props: { ...center, r: 68, fill: this.fill(), onPress: this.tap },
        }),
        drawData({
          type: Circle,
          props: {
            ...center,
            r: 42,
            fill: 'none',
            stroke: '#0b1622',
            strokeWidth: 3,
            strokeOpacity: 0.35,
            onPress: this.tap,
          },
        }),
        drawData({
          type: Circle,
          props: { ...center, r: 14, fill: ring, onPress: this.tap },
        }),
      ],
    };
  });
}

const HEART = {
  name: 'heart',
  size: 84,
  color: LINE_COLOR.routing,
  codepoint: 'U+2665',
} as const;
const STAR = {
  name: 'star',
  size: 56,
  color: LINE_COLOR.styling,
  codepoint: 'U+2605',
} as const;

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, NgComponentOutlet],
  template: `
    <PackagePanel
      route="VectorIcons"
      title="Vector Icons"
      body="Switch between a star and a heart glyph rendered from a custom icon set."
    >
      <view class="pkg-card">
        <PackageCardHeader
          eyebrow="GLYPH SPECIMEN"
          title="Custom icon set"
          [pill]="spec().name.toUpperCase()"
          [color]="spec().color"
        />
        <view class="pkg-icon-stage">
          <view class="pkg-icon-ring" [style]="{ borderColor: spec().color }">
            <ng-container
              [ngComponentOutlet]="icon.component"
              [ngComponentOutletInputs]="inputs()"
            />
          </view>
        </view>
        <view class="pkg-meta-row">
          <view class="pkg-meta-cell"
            ><text class="pkg-eyebrow">NAME</text
            ><text class="pkg-metric-value-sm">{{ spec().name }}</text></view
          >
          <view class="pkg-meta-cell"
            ><text class="pkg-eyebrow">CODEPOINT</text
            ><text class="pkg-metric-value-sm">{{
              spec().codepoint
            }}</text></view
          >
          <view class="pkg-meta-cell"
            ><text class="pkg-eyebrow">SIZE</text
            ><text class="pkg-metric-value-sm">{{ spec().size }} pt</text></view
          >
        </view>
        <ActionButton
          [color]="spec().color"
          title="Switch icon"
          testID="swap-icon"
          (press)="heart.set(!heart())"
        />
      </view>
    </PackagePanel>
  `,
})
export class GlyphScreen {
  readonly heart = signal(false);
  readonly spec = computed(() => (this.heart() ? HEART : STAR));
  readonly icon = createIconSet(
    { star: 9_733, heart: 9_829 },
    'Helvetica',
    'Helvetica.ttf',
  );
  readonly inputs = computed(() => {
    const { name, size, color } = this.spec();
    return this.icon.inputs({ testID: 'glyph', name, size, color });
  });
}
