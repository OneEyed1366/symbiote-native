<script lang="ts">
  import type { Snippet } from 'svelte';
  import ScreenHero from '../components/ScreenHero.svelte';
  import type { ITourRouteName } from '../navigation-lines';
  let {
    route,
    title,
    body,
    children,
  }: { route: ITourRouteName; title: string; body: string; children: Snippet } =
    $props();
</script>

<scroll-view class="screen" p={{ contentInsetAdjustmentBehavior: 'automatic' }}>
  <view class="scroll-content">
    <ScreenHero {route} {title} {body} />
    {@render children()}
  </view>
</scroll-view>
