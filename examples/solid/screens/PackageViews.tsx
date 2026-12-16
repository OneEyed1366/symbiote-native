import { createSignal } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { registerComponent, resolveClassName } from '@symbiote-native/engine';
import Lottie from '../scratch/generated/lottie';
import type { ILottieViewHandle } from '../scratch/generated/lottie/LottieView';
import WebView from '../scratch/generated/webview';
import { Svg, Circle } from '../scratch/generated/svg';
import { createIconSet } from '../scratch/generated/icons';
import { ScreenHero } from '../components/ScreenHero';
import { ActionButton } from '../components/ActionButton';
import { LINE_COLOR, type ITourRouteName } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

function events(names: string[], direct: boolean) {
  return names.map(name => ({
    raw: `top${name}`,
    listener: name.charAt(0).toLowerCase() + name.slice(1),
    direct,
  }));
}
registerComponent('LottieAnimationView', {
  events: events(
    ['AnimationFinish', 'AnimationLoaded', 'AnimationFailure'],
    false,
  ),
});
registerComponent('RNCWebView', {
  events: events(
    [
      'Message',
      'LoadingStart',
      'LoadingFinish',
      'LoadingError',
      'LoadingProgress',
      'ShouldStartLoadWithRequest',
    ],
    true,
  ),
});

function panel(
  route: ITourRouteName,
  title: string,
  body: string,
  content: JSX.Element,
) {
  return (
    <scroll-view class="screen" contentInsetAdjustmentBehavior="automatic">
      <view class="scroll-content">
        <ScreenHero route={route} title={title} body={body} />
        {content}
      </view>
    </scroll-view>
  );
}

const accent = LINE_COLOR.presentation;
const animation = {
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

export function LottieScreen() {
  let player: ILottieViewHandle | undefined;
  const [plays, count] = createSignal(0);
  return panel(
    ROUTE_NAME.Lottie,
    'Lottie',
    'Replay the slide. Each completed pass adds one.',
    <view>
      <text class="hero-title" testID="plays">{`Finished ${plays()}`}</text>
      <view class="pager-preview">
        <Lottie
          ref={handle => {
            player = handle;
          }}
          style={resolveClassName('flex1')}
          source={animation}
          autoPlay
          loop={false}
          onAnimationFinish={cancelled => {
            if (!cancelled) count(value => value + 1);
          }}
        />
      </view>
      <ActionButton
        color={accent}
        title="Replay"
        testID="replay"
        onPress={() => player?.play()}
      />
    </view>,
  );
}

const pages = [1, 2].map(number => ({
  html: `<meta name="viewport" content="width=device-width"><body style="font:24px system-ui;text-align:center">Page ${number}<script>window.ReactNativeWebView.postMessage(document.body.firstChild.textContent)</script>`,
}));
export function WebViewScreen() {
  const [index, swap] = createSignal(0);
  const [message, receive] = createSignal('Waiting');
  return panel(
    ROUTE_NAME.WebView,
    'WebView',
    'Compare the local page with the message it sends to the app.',
    <view>
      <text class="hero-title" testID="message">
        {message()}
      </text>
      <view class="pager-preview">
        <WebView
          source={pages[index()]}
          originWhitelist={['*']}
          onMessage={event => receive(event.nativeEvent.data)}
        />
      </view>
      <ActionButton
        color={accent}
        title="Next page"
        testID="next-page"
        onPress={() => swap(1 - index())}
      />
    </view>,
  );
}

export function SvgScreen() {
  const [taps, count] = createSignal(0);
  return panel(
    ROUTE_NAME.Svg,
    'SVG',
    'Tap inside the circle to switch its fill.',
    <view>
      <text class="hero-title" testID="presses">{`Taps ${taps()}`}</text>
      <Svg width={160} height={160} testID="drawing">
        <Circle
          cx={80}
          cy={80}
          r={68}
          fill={taps() % 2 ? accent : LINE_COLOR.styling}
          onPress={() => count(value => value + 1)}
        />
      </Svg>
    </view>,
  );
}

const Icon = createIconSet(
  { star: 9_733, heart: 9_829 },
  'Helvetica',
  'Helvetica.ttf',
);
export function VectorIconsScreen() {
  const [heart, toggle] = createSignal(false);
  return panel(
    ROUTE_NAME.VectorIcons,
    'Vector Icons',
    'Switch between a small star and a large heart.',
    <view>
      <Icon
        testID="glyph"
        name={heart() ? 'heart' : 'star'}
        color={heart() ? accent : LINE_COLOR.styling}
        size={heart() ? 84 : 56}
      />
      <ActionButton
        color={accent}
        title="Switch icon"
        testID="swap-icon"
        onPress={() => toggle(!heart())}
      />
    </view>,
  );
}
