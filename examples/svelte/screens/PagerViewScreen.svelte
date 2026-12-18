<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import PagerView from '../scratch/generated/pager-view';
  import {
    DrawNode,
    pageSnippet,
  } from '../scratch/generated/pager-view/draw-node';
  import { drawData } from '../scratch/generated/pager-view/ported-component';
  import PackagePanel from './PackagePanel.svelte';
  import PackageCardHeader from './PackageCardHeader.svelte';
  import PagerSlide from './PagerSlide.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const color = LINE_COLOR.presentation;
  const slides = [
    {
      tag: 'INITIAL',
      caption: 'Mounted at startup with lazy preload distance 0.',
      accent: color,
    },
    {
      tag: 'SWIPE',
      caption: 'Mounts on first visit and stays warm when swiping back.',
      accent: LINE_COLOR.structure,
    },
    {
      tag: 'SKIPPED ON JUMP',
      caption: 'Never mounts when jumping directly from page 1 to 5.',
      accent: LINE_COLOR.styling,
    },
    {
      tag: 'ON DEMAND',
      caption: 'Waits until a swipe or command actually lands here.',
      accent: LINE_COLOR.performance,
    },
    {
      tag: 'FINAL',
      caption: 'Reached via setPageWithoutAnimation without mounting 2–4.',
      accent: LINE_COLOR.routing,
    },
  ];
  const mounted = new SvelteSet<number>();
  const pages = slides.map((slide, key) =>
    drawData({
      type: 'view',
      props: { key, collapsable: false },
      children: drawData({
        type: PagerSlide,
        props: { ...slide, number: key + 1, count: slides.length, mounted },
      }),
    }),
  );
  let pager: ReturnType<typeof PagerView>;
  let selected = $state(1);
</script>

{#snippet content()}<DrawNode value={pages} />{/snippet}
<PackagePanel
  route={ROUTE_NAME.PagerView}
  title="Pager View"
  body="Swipe between slides or jump to the end. Each page mounts lazily on first visit."
>
  <view class="pkg-pager">
    <PagerView
      bind:this={pager}
      lazy
      lazyPreloadDistance={0}
      style={{ flex: 1 }}
      children={pageSnippet(content, () => pages)}
      onPageSelected={event => {
        selected = event.nativeEvent.position + 1;
      }}
    />
  </view>
  <view class="pkg-dots">
    {#each slides as slide, index (slide.tag)}
      {@const isCurrent = selected === index + 1}
      {@const inactive = mounted.has(index + 1) ? '#4b6b8f' : '#28405d'}
      <view
        class="pkg-dot"
        style={{
          width: isCurrent ? 24 : 8,
          backgroundColor: isCurrent ? slide.accent : inactive,
        }}
      />
    {/each}
  </view>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="LAZY LIFECYCLE"
      title="Mounted pages"
      pillText="PRELOAD 0"
      pillColor={color}
    />
    <view class="pkg-metric-row">
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">ACTIVE SLIDE</text>
        <text class="pkg-metric-value-sm" testID="pager-selection">
          {`Selected ${selected}`}
        </text>
      </view>
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">IN MEMORY</text>
        <text class="pkg-metric-value-sm" testID="pager-mounted">
          {`Mounted ${[...mounted].sort().join(', ')}`}
        </text>
      </view>
    </view>
    <view class="pkg-actions-stretch">
      <view class="flex1">
        <ActionButton
          {color}
          title="Animate to first"
          testID="pager-first"
          onPress={() => pager.setPage?.(0)}
        />
      </view>
      <view class="flex1">
        <ActionButton
          color={LINE_COLOR.routing}
          title="Jump to last"
          testID="pager-last"
          onPress={() => pager.setPageWithoutAnimation?.(slides.length - 1)}
        />
      </view>
    </view>
  </view>
</PackagePanel>
