<script lang="ts">
import { registerComponent } from '@symbiote-native/engine';

registerComponent('RNCPicker', {
  events: [{ raw: 'topChange', listener: 'change', direct: false }],
});
</script>

<script setup lang="ts">
import { LINE_COLOR } from '../navigation-lines';
import { computed, ref } from 'vue';
import { Picker, PickerItem } from '../scratch/generated/picker';
import PackagePanel from './PackagePanel.vue';
import PackageCardHeader from './PackageCardHeader.vue';
import { ROUTE_NAME } from '../routes';

const sizes = ['Small', 'Medium', 'Large'] as const;
const index = ref(1);
const value = ref<(typeof sizes)[number]>(sizes[1]);
function select(next: string | number, row: number) {
  const size = sizes.find(label => label === next);
  if (size) value.value = size;
  index.value = row;
}

const boxes = {
  Small: { width: 84, height: 36 },
  Medium: { width: 136, height: 48 },
  Large: { width: 204, height: 60 },
};
const box = computed(() => boxes[value.value]);
</script>
<template>
  <PackagePanel
    :route="ROUTE_NAME.Picker"
    title="Picker"
    body="Spin the native wheel to resize the preview. The first row reports index 0."
  >
    <PackageCardHeader
      eyebrow="LIVE PREVIEW"
      title="Selected size"
      :pill-text="`${value} (${index})`"
      :pill-color="LINE_COLOR.presentation"
      pillTestID="picker-result"
    />
    <view class="pkg-size-stage">
      <view
        class="pkg-size-box"
        :style="box"
      >
        <text class="pkg-size-box-text">
          {{ box.width }} × {{ box.height }} pt
        </text>
      </view>
    </view>
    <view class="pkg-stage-flush">
      <Picker
        :selectedValue="value"
        :onValueChange="select"
        themeVariant="dark"
        :itemStyle="{ color: '#ffffff' }"
      >
        <PickerItem
          v-for="size in sizes"
          :key="size"
          :label="size"
          :value="size"
        />
      </Picker>
    </view>
  </PackagePanel>
</template>
