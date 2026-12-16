<script lang="ts">
  import PagerView from '../scratch/generated/pager-view';
  import {
    DrawNode,
    pageSnippet,
  } from '../scratch/generated/pager-view/draw-node';
  import { drawData } from '../scratch/generated/pager-view/ported-component';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const color = LINE_COLOR.presentation;
  const count = 5;
  const pages = Array.from({ length: count }, (_, key) =>
    drawData({
      type: 'view',
      props: { key, collapsable: false, testID: `pager-page-${key + 1}` },
      children: drawData({
        type: 'text',
        props: { class: 'hero-title' },
        children: `Page ${key + 1} of ${count}`,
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
  body="Swipe between pages or jump to either end."
>
  <view class="package-preview">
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
  <text class="info-text" testID="pager-selection">
    {`Selected ${selected}`}
  </text>
  <ActionButton
    {color}
    title="Animate to first"
    testID="pager-first"
    onPress={() => pager.setPage?.(0)}
  />
  <ActionButton
    {color}
    title="Jump to last"
    testID="pager-last"
    onPress={() => pager.setPageWithoutAnimation?.(count - 1)}
  />
</PackagePanel>
