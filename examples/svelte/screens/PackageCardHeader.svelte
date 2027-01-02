<script lang="ts">
  let {
    eyebrow,
    title,
    pillText,
    pillColor,
    pillTestID,
  }: {
    eyebrow: string;
    title: string;
    pillText: string;
    pillColor?: string;
    pillTestID?: string;
  } = $props();
</script>

<view class="pkg-card-header">
  <view class="pkg-card-header-copy">
    <text class="pkg-eyebrow">{eyebrow}</text>
    <text class="pkg-card-title">{title}</text>
  </view>
  <view class="pkg-pill">
    <text
      class="pkg-pill-text"
      style={{ color: pillColor }}
      testID={pillTestID}
    >
      {pillText}
    </text>
  </view>
</view>
