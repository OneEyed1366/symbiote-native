<script setup lang="ts">
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';

defineProps<{
  testID: string;
  label: string;
  isSelected: boolean;
}>();
const emit = defineEmits<{ press: [] }>();
const accent = LINE_COLOR[NAV_LINE.Presentation];
</script>

<template>
  <pressable
    :testID="testID"
    :class="
      isSelected
        ? 'choice-chip pkg-choice pkg-choice-selected'
        : 'choice-chip pkg-choice'
    "
    @press="emit('press')"
  >
    <text
      class="choice-chip-text"
      :style="{ color: isSelected ? '#0b1622' : accent }"
    >
      {{ label }}
    </text>
  </pressable>
</template>
