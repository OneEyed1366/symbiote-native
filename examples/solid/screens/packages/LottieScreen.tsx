import type { ILottieViewHandle } from '../../scratch/generated/lottie/LottieView';
import { createSignal } from 'solid-js';
import { registerComponent, resolveClassName } from '@symbiote-native/engine';
import Lottie from '../../scratch/generated/lottie';
import { ActionButton } from '../../components/ActionButton';
import { LINE_COLOR, NAV_LINE } from '../../navigation-lines';
import { ROUTE_NAME } from '../../routes';
import { PackageCardHeader, renderPackagePanel } from './PackagePanel';

const ACCENT = LINE_COLOR[NAV_LINE.Presentation];
const STRUCTURE = LINE_COLOR[NAV_LINE.Structure];

// Fabric normalizes `onAnimationFinish` to `topAnimationFinish`
registerComponent('LottieAnimationView', {
  events: ['Finish', 'Loaded', 'Failure'].map(name => ({
    raw: `topAnimation${name}`,
    listener: `animation${name}`,
    direct: false,
  })),
});

const ANIMATION = {
  v: '5.7.4',
  fr: 30,
  ip: 0,
  op: 30,
  w: 280,
  h: 110,
  assets: [],
  layers: [
    {
      ty: 1,
      ind: 1,
      nm: 'Beacon',
      sw: 38,
      sh: 38,
      sc: ACCENT,
      ip: 0,
      op: 30,
      st: 0,
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        a: { a: 0, k: [19, 19, 0] },
        s: {
          a: 1,
          k: [
            {
              t: 0,
              s: [85, 85, 100],
              e: [115, 115, 100],
              i: { x: [0.5], y: [1] },
              o: { x: [0.5], y: [0] },
            },
            {
              t: 15,
              s: [115, 115, 100],
              e: [85, 85, 100],
              i: { x: [0.5], y: [1] },
              o: { x: [0.5], y: [0] },
            },
            { t: 29, s: [85, 85, 100] },
          ],
        },
        r: {
          a: 1,
          k: [
            {
              t: 0,
              s: [45],
              e: [225],
              i: { x: [0.6], y: [1] },
              o: { x: [0.4], y: [0] },
            },
            { t: 29, s: [225] },
          ],
        },
        p: {
          a: 1,
          k: [
            {
              t: 0,
              s: [42, 55, 0],
              e: [238, 55, 0],
              i: { x: [0.6], y: [1] },
              o: { x: [0.4], y: [0] },
            },
            { t: 29, s: [238, 55, 0] },
          ],
        },
      },
    },
    {
      ty: 1,
      ind: 2,
      nm: 'Echo',
      sw: 18,
      sh: 18,
      sc: STRUCTURE,
      ip: 0,
      op: 30,
      st: 0,
      sr: 1,
      ks: {
        o: { a: 0, k: 75 },
        a: { a: 0, k: [9, 9, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 45 },
        p: {
          a: 1,
          k: [
            {
              t: 0,
              s: [238, 55, 0],
              e: [42, 55, 0],
              i: { x: [0.6], y: [1] },
              o: { x: [0.4], y: [0] },
            },
            { t: 29, s: [42, 55, 0] },
          ],
        },
      },
    },
    {
      ty: 1,
      ind: 3,
      nm: 'Track',
      sw: 224,
      sh: 3,
      sc: '#1e3552',
      ip: 0,
      op: 30,
      st: 0,
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        a: { a: 0, k: [112, 1.5, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [140, 55, 0] },
      },
    },
  ],
};

export function LottieScreen() {
  const [plays, setPlays] = createSignal(0);

  function onFinish(isCancelled: boolean) {
    if (!isCancelled) setPlays(count => count + 1);
  }

  let player: ILottieViewHandle | undefined;
  return renderPackagePanel({
    route: ROUTE_NAME.Lottie,
    title: 'Lottie',
    body: 'Replay the native vector pass. Each completed cycle increments the counter.',
    content: (
      <>
        <PackageCardHeader
          eyebrow="VECTOR PLAYBACK"
          title="30 fps composition"
          pillText={`Finished ${plays()}`}
          pillColor={ACCENT}
          pillTestID="plays"
        />
        <view class="pkg-lottie-stage">
          <Lottie
            ref={handle => {
              player = handle;
            }}
            source={ANIMATION}
            style={resolveClassName('pkg-lottie-canvas')}
            autoPlay
            loop={false}
            onAnimationFinish={onFinish}
          />
        </view>
        <ActionButton
          color={ACCENT}
          title="Replay"
          testID="replay"
          onPress={() => player?.play()}
        />
      </>
    ),
  });
}
