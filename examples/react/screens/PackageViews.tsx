import { useRef, useState, type ReactNode } from 'react';
import { registerComponent } from '@symbiote-native/engine';
import { Picker } from '../scratch/generated/picker';
import Lottie from '../scratch/generated/lottie';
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
registerComponent('RNCPicker', { events: events(['Change'], false) });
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
  content: ReactNode,
) {
  return (
    <scroll-view className="screen" contentInsetAdjustmentBehavior="automatic">
      <view className="scroll-content">
        <ScreenHero route={route} title={title} body={body} />
        <view className="log-card">{content}</view>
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
const fill = { flex: 1 };
export function LottieScreen() {
  const player = useRef<Lottie>(null);
  const [plays, count] = useState(0);
  return panel(
    ROUTE_NAME.Lottie,
    'Lottie',
    'Replay the slide. Each completed pass adds one.',
    <view>
      <text className="hero-title" testID="plays">{`Finished ${plays}`}</text>
      <view className="package-preview">
        <Lottie
          ref={player}
          style={fill}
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
        onPress={() => player.current?.play()}
      />
    </view>,
  );
}

const pages = [1, 2].map(number => ({
  html: `<meta name="viewport" content="width=device-width"><body style="font:24px system-ui;text-align:center">Page ${number}<script>window.ReactNativeWebView.postMessage(document.body.firstChild.textContent)</script>`,
}));
export function WebViewScreen() {
  const [index, swap] = useState(0);
  const [message, receive] = useState('Waiting');
  return panel(
    ROUTE_NAME.WebView,
    'WebView',
    'Compare the local page with the message it sends to the app.',
    <view>
      <text className="hero-title" testID="message">
        {message}
      </text>
      <view className="package-preview">
        <WebView
          source={pages[index]}
          originWhitelist={['*']}
          onMessage={event => receive(event.nativeEvent.data)}
        />
      </view>
      <ActionButton
        color={accent}
        title="Next page"
        testID="next-page"
        onPress={() => swap(1 - index)}
      />
    </view>,
  );
}

export function SvgScreen() {
  const [taps, count] = useState(0);
  return panel(
    ROUTE_NAME.Svg,
    'SVG',
    'Tap inside the circle to switch its fill.',
    <view>
      <text className="hero-title" testID="presses">{`Taps ${taps}`}</text>
      <Svg width={160} height={160} testID="drawing">
        <Circle
          cx={80}
          cy={80}
          r={68}
          fill={taps % 2 ? accent : LINE_COLOR.styling}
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
  const [heart, toggle] = useState(false);
  return panel(
    ROUTE_NAME.VectorIcons,
    'Vector Icons',
    'Switch between a small star and a large heart.',
    <view>
      <Icon
        testID="glyph"
        name={heart ? 'heart' : 'star'}
        color={heart ? accent : LINE_COLOR.styling}
        size={heart ? 84 : 56}
      />
      <ActionButton
        color={accent}
        title="Switch icon"
        testID="swap-icon"
        onPress={() => toggle(!heart)}
      />
    </view>,
  );
}

const sizes = ['Small', 'Medium', 'Large'] as const;
type ISize = (typeof sizes)[number];
export function PickerScreen() {
  const [index, select] = useState(1);
  const [size, change] = useState<ISize>(sizes[1]);
  return panel(
    ROUTE_NAME.Picker,
    'Picker',
    'Choose a size. The first row has index zero.',
    <view>
      <text
        className="hero-title"
        testID="picker-result"
      >{`${size} (${index})`}</text>
      <Picker
        selectedValue={size}
        onValueChange={(value, row) => {
          const next = sizes.find(label => label === value);
          if (next) change(next);
          select(row);
        }}
      >
        {sizes.map(label => (
          <Picker.Item key={label} label={label} value={label} />
        ))}
      </Picker>
    </view>,
  );
}
