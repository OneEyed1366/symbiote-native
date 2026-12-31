<script setup lang="ts">
import { computed, ref } from 'vue';
import { createIconSet } from '@symbiote-native/vector-icons/vue';
import PackagePanel from './PackagePanel.vue';
import PackageCardHeader from './PackageCardHeader.vue';
import ActionButton from '../components/ActionButton.vue';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const Icon = createIconSet(
  { star: 9_733, heart: 9_829 },
  'Helvetica',
  'Helvetica.ttf',
);
const heart = ref(false);
const spec = computed(() =>
  heart.value
    ? ({
        name: 'heart',
        codepoint: 'U+2665',
        size: 84,
        color: LINE_COLOR.routing,
      } as const)
    : ({
        name: 'star',
        codepoint: 'U+2605',
        size: 56,
        color: LINE_COLOR.styling,
      } as const),
);
</script>
<template>
  <PackagePanel
    :route="ROUTE_NAME.VectorIcons"
    title="Vector Icons"
    body="Switch between a star and a heart glyph rendered from a custom icon set."
  >
    <PackageCardHeader
      eyebrow="GLYPH SPECIMEN"
      title="Custom icon set"
      :pill-text="spec.name.toUpperCase()"
      :pill-color="spec.color"
    />
    <view class="pkg-icon-stage">
      <view
        class="pkg-icon-ring"
        :style="{ borderColor: spec.color }"
      >
        <Icon
          testID="glyph"
          :name="spec.name"
          :color="spec.color"
          :size="spec.size"
        />
      </view>
    </view>
    <view class="pkg-meta-row">
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">
          NAME
        </text>
        <text class="pkg-metric-value-sm">
          {{ spec.name }}
        </text>
      </view>
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">
          CODEPOINT
        </text>
        <text class="pkg-metric-value-sm">
          {{ spec.codepoint }}
        </text>
      </view>
      <view class="pkg-meta-cell">
        <text class="pkg-eyebrow">
          SIZE
        </text>
        <text class="pkg-metric-value-sm">
          {{ spec.size }} pt
        </text>
      </view>
    </view>
    <ActionButton
      :color="spec.color"
      title="Switch icon"
      testID="swap-icon"
      :on-press="() => (heart = !heart)"
    />
  </PackagePanel>
</template>
