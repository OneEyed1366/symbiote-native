import { Component, computed, signal } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { SYMBIOTE_ELEMENTS } from '@symbiote-native/angular';
import LottieView from '../../scratch/generated/lottie';
import { WebViewComponent } from '../../scratch/generated/webview/WebView.ios';
import Svg from '../../scratch/generated/svg/elements/Svg';
import Circle from '../../scratch/generated/svg/elements/Circle';
import { drawData } from '../../scratch/generated/svg/ported-component';
import { createIconSet } from '../../scratch/generated/icons';
import { LINE_COLOR } from '../navigation-lines';
import { accent, PackagePanel, PANEL_IMPORTS } from './package-panel';

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, LottieView],
  template: ` <PackagePanel
    route="Lottie"
    title="Lottie"
    body="Replay the slide. Each completed pass adds one."
  >
    <text testID="plays" class="hero-title">Finished {{ plays() }}</text>
    <LottieView
      #player
      [style]="{ height: 160 }"
      [source]="animation"
      [autoPlay]="true"
      [loop]="false"
      [onAnimationFinish]="finish"
    />
    <ActionButton
      [color]="color"
      title="Replay"
      testID="replay"
      (press)="player.play()"
    />
  </PackagePanel>`,
})
export class AnimationScreen {
  readonly color = accent;
  readonly plays = signal(0);
  readonly finish = (cancelled: boolean) => {
    if (!cancelled) this.plays.update(n => n + 1);
  };
  readonly animation = {
    v: '5.7.4',
    fr: 30,
    ip: 0,
    op: 30,
    w: 240,
    h: 80,
    assets: [],
    layers: [
      {
        ty: 1,
        ind: 1,
        nm: 'Tile',
        sw: 36,
        sh: 36,
        sc: accent,
        ip: 0,
        op: 30,
        st: 0,
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          a: { a: 0, k: [18, 18, 0] },
          s: { a: 0, k: [100, 100, 100] },
          r: { a: 0, k: 45 },
          p: {
            a: 1,
            k: [
              {
                t: 0,
                s: [30, 40, 0],
                e: [210, 40, 0],
                i: { x: [0.6], y: [1] },
                o: { x: [0.4], y: [0] },
              },
              { t: 29, s: [210, 40, 0] },
            ],
          },
        },
      },
    ],
  };
}

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, WebViewComponent],
  template: ` <PackagePanel
    route="WebView"
    title="WebView"
    body="Compare the page with the message it sends to the app."
  >
    <text testID="message" class="hero-title">{{ message() }}</text>
    <view [style]="{ height: 160 }"
      ><WebViewComponent
        [source]="pages[index()]"
        [originWhitelist]="['*']"
        [onMessage]="receive"
    /></view>
    <ActionButton
      [color]="color"
      title="Next page"
      testID="next-page"
      (press)="index.set(1 - index())"
    />
  </PackagePanel>`,
})
export class BrowserScreen {
  readonly color = accent;
  readonly index = signal(0);
  readonly message = signal('Waiting');
  readonly receive = ({ nativeEvent }: { nativeEvent: { data: string } }) =>
    this.message.set(nativeEvent.data);
  readonly pages = [1, 2].map(n => ({
    html: `<meta name="viewport" content="width=device-width"><body style="font:24px system-ui;text-align:center">Page ${n}<script>window.ReactNativeWebView.postMessage(document.body.firstChild.textContent)</script>`,
  }));
}

@Component({
  standalone: true,
  imports: [PackagePanel, SYMBIOTE_ELEMENTS, Svg],
  template: ` <PackagePanel
    route="Svg"
    title="SVG"
    body="Tap inside the circle to switch its fill."
  >
    <text testID="presses" class="hero-title">Taps {{ taps() }}</text>
    <Svg [forwardedProps]="drawing()" />
  </PackagePanel>`,
})
export class DrawingScreen {
  readonly taps = signal(0);
  readonly drawing = computed(() => ({
    width: 160,
    height: 160,
    testID: 'drawing',
    children: drawData({
      type: Circle,
      props: {
        cx: 80,
        cy: 80,
        r: 68,
        fill: this.taps() % 2 ? accent : LINE_COLOR.styling,
        onPress: () => this.taps.update(n => n + 1),
      },
    }),
  }));
}

@Component({
  standalone: true,
  imports: [PANEL_IMPORTS, NgComponentOutlet],
  template: ` <PackagePanel
    route="VectorIcons"
    title="Vector Icons"
    body="Switch between a small star and a large heart."
  >
    <ng-container
      [ngComponentOutlet]="icon.component"
      [ngComponentOutletInputs]="inputs()"
    />
    <ActionButton
      [color]="color"
      title="Switch icon"
      testID="swap-icon"
      (press)="heart.set(!heart())"
    />
  </PackagePanel>`,
})
export class GlyphScreen {
  readonly color = accent;
  readonly heart = signal(false);
  readonly icon = createIconSet(
    { star: 9_733, heart: 9_829 },
    'Helvetica',
    'Helvetica.ttf',
  );
  readonly inputs = computed(() =>
    this.icon.inputs({
      testID: 'glyph',
      name: this.heart() ? 'heart' : 'star',
      size: this.heart() ? 84 : 56,
      color: this.heart() ? accent : LINE_COLOR.styling,
    }),
  );
}
