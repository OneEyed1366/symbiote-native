<script setup lang="ts">
import { computed, ref } from 'vue';
import { Platform } from '@symbiote-native/vue';
import Picker from '../scratch/generated/datetimepicker';
import ActionButton from '../components/ActionButton.vue';
import ScreenHero from '../components/ScreenHero.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const initial = new Date(2026, 0, 1, 12);
const inline = Platform.select({ ios: true, default: false });
const accent = LINE_COLOR[NAV_LINE.Presentation];
const mode = ref<'date' | 'time'>('date');
const visible = ref(inline);
const value = ref(initial);
const digits = (number: number) => String(number).padStart(2, '0');
const day = computed(() => {
  const date = value.value;
  return [
    date.getFullYear(),
    digits(date.getMonth() + 1),
    digits(date.getDate()),
  ].join('-');
});
const time = computed(
  () => `${digits(value.value.getHours())}:${digits(value.value.getMinutes())}`,
);

function show(next: 'date' | 'time') {
  mode.value = next;
  visible.value = true;
}
function dismiss() {
  visible.value = inline;
}
function select(_: unknown, date: Date) {
  value.value = date;
  dismiss();
}
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.DateTimePicker"
      title="Date and time"
      body="Choose a date or time. Reset returns both to January 1, 2026 at noon."
    />
    <view class="log-card">
      <text class="hero-title" testID="date-value">{{ day }}</text>
      <text class="info-text" testID="time-value">{{ time }}</text>
      <view class="choice-row">
        <ActionButton
          :color="accent"
          title="Date"
          testID="date-show"
          :on-press="() => show('date')"
        />
        <ActionButton
          :color="accent"
          title="Time"
          testID="time-show"
          :on-press="() => show('time')"
        />
        <ActionButton
          :color="accent"
          title="Reset"
          testID="date-reset"
          :on-press="
            () => {
              value = initial;
            }
          "
        />
      </view>
      <Picker
        v-if="visible"
        :key="mode"
        :value="value"
        :mode="mode"
        display="spinner"
        :on-value-change="select"
        :on-dismiss="dismiss"
      />
    </view>
  </scroll-view>
</template>
