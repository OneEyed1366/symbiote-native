<script lang="ts">
  import { Svg, Circle, Line } from '@symbiote-native/svg/svelte';
  import PackageCardHeader from './PackageCardHeader.svelte';
  import PackagePanel from './PackagePanel.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  let taps = $state(0);
  const GRID_STROKE = '#1a2f4a';
  const isAlt = $derived(taps % 2 === 1);
  const fill = $derived(isAlt ? LINE_COLOR.presentation : LINE_COLOR.styling);
  const ring = $derived(isAlt ? LINE_COLOR.styling : LINE_COLOR.presentation);
  function onTap() {
    taps++;
  }
</script>

<PackagePanel
  route={ROUTE_NAME.Svg}
  title="SVG"
  body="Tap the target to toggle its vector fill and inner ring."
>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="INTERACTIVE CANVAS"
      title="Vector target"
      pillText={`Taps ${taps}`}
      pillColor={fill}
      pillTestID="presses"
    />
    <view class="pkg-svg-stage">
      <Svg width={200} height={200} viewBox="0 0 200 200" testID="drawing">
        <Circle
          cx={100}
          cy={100}
          r={92}
          fill="none"
          stroke="#1e3552"
          strokeWidth={1.5}
          strokeDasharray="6 6"
        />
        <Line x1={100} y1={8} x2={100} y2={192} stroke={GRID_STROKE} />
        <Line x1={8} y1={100} x2={192} y2={100} stroke={GRID_STROKE} />
        <Circle cx={100} cy={100} r={68} {fill} onPress={onTap} />
        <Circle
          cx={100}
          cy={100}
          r={42}
          fill="none"
          stroke="#0b1622"
          strokeWidth={3}
          strokeOpacity={0.35}
          onPress={onTap}
        />
        <Circle cx={100} cy={100} r={14} fill={ring} onPress={onTap} />
      </Svg>
    </view>
    <view class="pkg-swatch-row">
      <view class="pkg-swatch-dot" style={{ backgroundColor: fill }} />
      <text class="pkg-card-note">{`Active fill ${fill}`}</text>
    </view>
  </view>
</PackagePanel>
