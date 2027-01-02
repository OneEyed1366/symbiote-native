<script lang="ts">
  import { onMount } from 'svelte';
  let {
    number,
    tag,
    caption,
    accent,
    count,
    mounted,
  }: {
    number: number;
    tag: string;
    caption: string;
    accent: string;
    count: number;
    mounted: Set<number>;
  } = $props();
  onMount(() => {
    const current = number;
    mounted.add(current);
    return () => {
      mounted.delete(current);
    };
  });
</script>

<view class="pkg-pager-slide" testID={`pager-page-${number}`}>
  <view class="pkg-pager-bar" style={{ backgroundColor: accent }} />
  <view class="pkg-pager-slide-body">
    <view class="pkg-pager-slide-top">
      <view class="pkg-pager-num" style={{ backgroundColor: accent }}>
        <text class="pkg-pager-num-text">{`0${number}`}</text>
      </view>
      <view class="pkg-pill">
        <text class="pkg-pill-text" style={{ color: accent }}>{tag}</text>
      </view>
    </view>
    <view class="pkg-card-header-copy">
      <text class="pkg-pager-title">{`Page ${number} of ${count}`}</text>
      <text class="pkg-pager-caption">{caption}</text>
    </view>
  </view>
</view>
