<script lang="ts">
  import { createIconSet } from '@symbiote-native/vector-icons/svelte';
  import PackageCardHeader from './PackageCardHeader.svelte';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  const ICON_GLYPHS = { star: 9_733, heart: 9_829 } as const;
  const Icon = createIconSet(ICON_GLYPHS, 'Helvetica', 'Helvetica.ttf');

  type IGlyphSpec = {
    name: keyof typeof ICON_GLYPHS;
    pill: string;
    codepoint: string;
    color: string;
    size: number;
  };

  const STAR_SPEC: IGlyphSpec = {
    name: 'star',
    pill: 'STAR',
    codepoint: 'U+2605',
    color: LINE_COLOR.styling,
    size: 56,
  };

  const HEART_SPEC: IGlyphSpec = {
    name: 'heart',
    pill: 'HEART',
    codepoint: 'U+2665',
    color: LINE_COLOR.routing,
    size: 84,
  };

  let isHeart = $state(false);
  const spec = $derived(isHeart ? HEART_SPEC : STAR_SPEC);
</script>

<PackagePanel
  route={ROUTE_NAME.VectorIcons}
  title="Vector Icons"
  body="Switch between a star and a heart glyph rendered from a custom icon set."
>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="GLYPH SPECIMEN"
      title="Custom icon set"
      pillText={spec.pill}
      pillColor={spec.color}
    />
    <view class="pkg-icon-stage">
      <view class="pkg-icon-ring" style={{ borderColor: spec.color }}>
        <Icon
          testID="glyph"
          name={spec.name}
          color={spec.color}
          size={spec.size}
        />
      </view>
    </view>
    <view class="pkg-meta-row">
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">NAME</text>
        <text class="pkg-metric-value-sm">{spec.name}</text>
      </view>
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">CODEPOINT</text>
        <text class="pkg-metric-value-sm">{spec.codepoint}</text>
      </view>
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">SIZE</text>
        <text class="pkg-metric-value-sm">{`${spec.size} pt`}</text>
      </view>
    </view>
    <ActionButton
      color={spec.color}
      title="Switch icon"
      testID="swap-icon"
      onPress={() => (isHeart = !isHeart)}
    />
  </view>
</PackagePanel>
