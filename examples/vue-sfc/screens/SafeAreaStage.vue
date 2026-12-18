<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  SafeAreaView,
  type Edge,
} from '../scratch/generated/safe-area-context';
import ActionButton from '../components/ActionButton.vue';
import { LINE_COLOR } from '../navigation-lines';
import PackageCardHeader from './PackageCardHeader.vue';
import PackageChip from './PackageChip.vue';

const presets = {
  all: { label: 'All edges', edges: ['top', 'right', 'bottom', 'left'] },
  vertical: { label: 'Top + bottom', edges: ['top', 'bottom'] },
  top: { label: 'Top only', edges: ['top'] },
  none: { label: 'No edges', edges: [] },
  horizontal: { label: 'Left + right', edges: ['left', 'right'] },
} satisfies Record<string, { label: string; edges: Edge[] }>;
const preset = ref<keyof typeof presets>('horizontal');
const active = computed(() => presets[preset.value]);
const modes = { padding: 'Padding', margin: 'Margin' };
const padding: keyof typeof modes = 'padding';
const mode = ref<keyof typeof modes>(padding);
function toggle() {
  mode.value = mode.value === padding ? 'margin' : padding;
}
</script>

<template>
  <PackageCardHeader
    eyebrow="INTERACTIVE STAGE"
    title="Native SafeAreaView"
    :pill-text="mode.toUpperCase()"
    :pill-color="LINE_COLOR.presentation"
  />
  <text class="pkg-card-note">
    Base padding is 8 pt. Padding mode adds safe-area insets inside the panel.
    Margin mode pushes it from the outer frame.
  </text>
  <view class="pkg-safe-stage">
    <SafeAreaView
      testID="safe-area-native-view"
      :mode="mode"
      :edges="active.edges"
      class="pkg-safe-panel"
    >
      <text class="pkg-safe-panel-title">
        Ported native content
      </text>
      <view
        class="pkg-actions"
        testID="safe-area-panel-mode"
      >
        <text
          class="pkg-safe-panel-copy"
          testID="inset-mode"
        >
          {{ mode }}
        </text>
        <text class="pkg-safe-panel-copy">
          · {{ active.label.toLowerCase() }}
        </text>
      </view>
    </SafeAreaView>
  </view>
  <view class="pkg-control-group">
    <text class="pkg-eyebrow">
      INSET MODE
    </text>
    <view class="pkg-actions">
      <PackageChip
        v-for="(label, item) in modes"
        :key="item"
        :testID="`safe-area-mode-${item}`"
        :label="label"
        :is-selected="mode === item"
        @press="mode = item"
      />
    </view>
  </view>
  <view class="pkg-control-group">
    <text class="pkg-eyebrow">
      ACTIVE EDGES
    </text>
    <view class="pkg-actions">
      <PackageChip
        v-for="(option, name) in presets"
        :key="name"
        :testID="`safe-area-edges-${name}`"
        :label="option.label"
        :is-selected="preset === name"
        @press="preset = name"
      />
    </view>
  </view>
  <ActionButton
    :color="LINE_COLOR.structure"
    title="Switch inset mode"
    testID="toggle-mode"
    :on-press="toggle"
  />
</template>
