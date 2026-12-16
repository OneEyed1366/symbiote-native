<script lang="ts">
import { registerComponent } from '@symbiote-native/engine';

registerComponent('RNCPicker', {
  events: [{ raw: 'topChange', listener: 'change', direct: false }],
});
</script>

<script setup lang="ts">
import { ref } from 'vue';
import { Picker, PickerItem } from '../scratch/generated/picker';
import ScreenHero from '../components/ScreenHero.vue';
import { ROUTE_NAME } from '../routes';

const sizes = ['Small', 'Medium', 'Large'] as const;
const index = ref(1);
const value = ref<(typeof sizes)[number]>(sizes[1]);
function select(next: string | number, row: number) {
  const size = sizes.find(label => label === next);
  if (size) value.value = size;
  index.value = row;
}
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.Picker"
      title="Picker"
      body="Choose a size. The first row has index zero."
    />
    <view class="log-card">
      <text class="hero-title" testID="picker-result"
        >{{ value }} ({{ index }})</text
      >
      <Picker :selectedValue="value" :onValueChange="select">
        <PickerItem
          v-for="size in sizes"
          :key="size"
          :label="size"
          :value="size"
        />
      </Picker>
    </view>
  </scroll-view>
</template>
