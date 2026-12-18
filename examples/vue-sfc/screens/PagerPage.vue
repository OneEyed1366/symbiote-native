<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';

const props = defineProps<{
  number: number;
  total: number;
  accent: string;
  tag: string;
  caption: string;
}>();
const emit = defineEmits<{ mountPage: [number]; removePage: [number] }>();
onMounted(() => emit('mountPage', props.number));
onUnmounted(() => emit('removePage', props.number));
</script>

<template>
  <view
    class="pkg-pager-slide"
    :testID="'pager-page-' + number"
  >
    <view
      class="pkg-pager-bar"
      :style="{ backgroundColor: accent }"
    />
    <view class="pkg-pager-slide-body">
      <view class="pkg-pager-slide-top">
        <view
          class="pkg-pager-num"
          :style="{ backgroundColor: accent }"
        >
          <text class="pkg-pager-num-text">
            0{{ number }}
          </text>
        </view>
        <view class="pkg-pill">
          <text
            class="pkg-pill-text"
            :style="{ color: accent }"
          >
            {{ tag }}
          </text>
        </view>
      </view>
      <view class="pkg-card-header-copy">
        <text class="pkg-pager-title">
          Page {{ number }} of {{ total }}
        </text>
        <text class="pkg-pager-caption">
          {{ caption }}
        </text>
      </view>
    </view>
  </view>
</template>
