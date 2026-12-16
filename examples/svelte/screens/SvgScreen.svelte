<script lang="ts">
  import { Svg, Circle } from '../scratch/generated/svg';
  import PackagePanel from './PackagePanel.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  let taps = $state(0);
</script>

<PackagePanel
  route={ROUTE_NAME.Svg}
  title="SVG"
  body="Tap inside the circle to switch its fill."
>
  <text class="hero-title" testID="presses">{`Taps ${taps}`}</text>
  <Svg width={160} height={160} testID="drawing">
    <Circle
      cx={80}
      cy={80}
      r={68}
      fill={taps % 2 ? LINE_COLOR.presentation : LINE_COLOR.styling}
      onPress={() => taps++}
    />
  </Svg>
</PackagePanel>
