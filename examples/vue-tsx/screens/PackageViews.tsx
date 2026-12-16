import { defineComponent, h, ref, type VNode } from 'vue';
import type { WebViewMessageEvent } from '../scratch/generated/webview/WebViewTypes';
import { StyleSheet } from '@symbiote-native/vue';
import { registerComponent } from '@symbiote-native/engine';
import Lottie from '../scratch/generated/lottie';
import WebView from '../scratch/generated/webview';
import { Picker, PickerItem } from '../scratch/generated/picker';
import { Svg, Circle } from '../scratch/generated/svg';
import { createIconSet } from '../scratch/generated/icons';
import { ActionButton } from '../components/ActionButton';
import { ScreenHero } from '../components/ScreenHero';
import { LINE_COLOR, NAV_LINE, type ITourRouteName } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const accent = LINE_COLOR[NAV_LINE.Presentation];
registerComponent('RNCPicker', {
  events: [{ raw: 'topChange', listener: 'change', direct: false }],
});
registerComponent('RNCWebView', {
  events: [
    'Message',
    'LoadingStart',
    'LoadingFinish',
    'LoadingError',
    'LoadingProgress',
    'ShouldStartLoadWithRequest',
  ].map(name => ({
    raw: `top${name}`,
    listener: name.charAt(0).toLowerCase() + name.slice(1),
    direct: true,
  })),
});
// Fabric normalizes `onAnimationFinish` to `topAnimationFinish`
registerComponent('LottieAnimationView', {
  events: ['Finish', 'Loaded', 'Failure'].map(name => ({
    raw: `topAnimation${name}`,
    listener: `animation${name}`,
    direct: false,
  })),
});
const highlight = LINE_COLOR[NAV_LINE.Styling];
const sizes = ['Small', 'Medium', 'Large'] as const;
type ISize = (typeof sizes)[number];
const Icon = createIconSet(
  { star: 9_733, heart: 9_829 },
  'Helvetica',
  'Helvetica.ttf',
);

function panel(
  route: ITourRouteName,
  title: string,
  body: string,
  content: VNode,
) {
  return (
    <scroll-view
      class="screen"
      contentContainerStyle="scroll-content"
      contentInsetAdjustmentBehavior="automatic"
    >
      <ScreenHero route={route} title={title} body={body} />
      <view class="log-card">{content}</view>
    </scroll-view>
  );
}

export const PickerScreen = defineComponent(() => {
  const value = ref<ISize>(sizes[1]);
  const index = ref(1);
  function select(next: string | number, row: number) {
    const size = sizes.find(label => label === next);
    if (size) value.value = size;
    index.value = row;
  }
  return () =>
    panel(
      ROUTE_NAME.Picker,
      'Picker',
      'Choose a size. The first row has index zero.',
      <view>
        <text
          class="hero-title"
          testID="picker-result"
        >{`${value.value} (${index.value})`}</text>
        <Picker selectedValue={value.value} onValueChange={select}>
          {sizes.map(label =>
            h(PickerItem, { key: label, label, value: label }),
          )}
        </Picker>
      </view>,
    );
});

export const SvgScreen = defineComponent(() => {
  const taps = ref(0);
  return () =>
    panel(
      ROUTE_NAME.Svg,
      'SVG',
      'Tap inside the circle to switch its fill.',
      <view>
        <text class="hero-title" testID="presses">{`Taps ${taps.value}`}</text>
        <Svg width={160} height={160} testID="drawing">
          <Circle
            cx={80}
            cy={80}
            r={68}
            fill={taps.value % 2 ? accent : highlight}
            onPress={() => {
              taps.value++;
            }}
          />
        </Svg>
      </view>,
    );
});

export const VectorIconsScreen = defineComponent(() => {
  const heart = ref(false);
  return () =>
    panel(
      ROUTE_NAME.VectorIcons,
      'Vector Icons',
      'Switch between a small star and a large heart.',
      <view>
        {h(Icon, {
          testID: 'glyph',
          name: heart.value ? 'heart' : 'star',
          color: heart.value ? LINE_COLOR[NAV_LINE.Routing] : highlight,
          size: heart.value ? 84 : 56,
        })}
        <ActionButton
          color={highlight}
          title="Switch icon"
          testID="swap-icon"
          onPress={() => {
            heart.value = !heart.value;
          }}
        />
      </view>,
    );
});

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

export const LottieScreen = defineComponent(() => {
  const plays = ref(0);
  const player = ref<{ play(): void }>();
  function finish(cancelled: boolean) {
    if (!cancelled) plays.value++;
  }
  return () =>
    panel(
      ROUTE_NAME.Lottie,
      'Lottie',
      'Replay the slide. Each completed pass adds one.',
      <view>
        <text
          class="hero-title"
          testID="plays"
        >{`Finished ${plays.value}`}</text>
        <Lottie
          ref={player}
          source={animation}
          style={styles.preview}
          autoPlay
          loop={false}
          onAnimationFinish={finish}
        />
        <ActionButton
          color={accent}
          title="Replay"
          testID="replay"
          onPress={() => player.value?.play()}
        />
      </view>,
    );
});

function page(number: number) {
  const label = `Page ${number}`;
  return {
    html: `<meta name="viewport" content="width=device-width"><body style="font:24px system-ui;text-align:center">${label}<script>window.ReactNativeWebView.postMessage(document.body.firstChild.textContent)</script>`,
  };
}

export const WebViewScreen = defineComponent(() => {
  const source = ref(page(1));
  const message = ref('Waiting');
  let current = 1;
  // Only a tap replaces `source`, so receiving a message cannot reload the page
  function nextPage() {
    source.value = page(++current);
  }
  return () =>
    panel(
      ROUTE_NAME.WebView,
      'WebView',
      'Compare the local page with the message it sends to the app.',
      <view>
        <text class="hero-title" testID="message">
          {message.value}
        </text>
        <view style={styles.preview}>
          <WebView
            source={source.value}
            originWhitelist={['*']}
            onMessage={(event: WebViewMessageEvent) => {
              message.value = event.nativeEvent.data;
            }}
          />
        </view>
        <ActionButton
          color={LINE_COLOR[NAV_LINE.Structure]}
          title="Next page"
          testID="next-page"
          onPress={nextPage}
        />
      </view>,
    );
});

const styles = StyleSheet.create({
  preview: { height: 120, width: '100%', marginVertical: 12 },
});
