<script lang="ts">
  import Lottie from '../scratch/generated/lottie';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const color = LINE_COLOR.presentation;
  const source = {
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
        sc: color,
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
  let player: ReturnType<typeof Lottie>;
  let plays = $state(0);
</script>

<PackagePanel
  route={ROUTE_NAME.Lottie}
  title="Lottie"
  body="Replay the slide. Each completed pass adds one."
>
  <text class="hero-title" testID="plays">{`Finished ${plays}`}</text>
  <view class="package-preview">
    <Lottie
      bind:this={player}
      {source}
      style={{ flex: 1 }}
      autoPlay
      loop={false}
      onAnimationFinish={cancelled => {
        if (!cancelled) plays++;
      }}
    />
  </view>
  <ActionButton
    {color}
    title="Replay"
    testID="replay"
    onPress={() => player.play()}
  />
</PackagePanel>
