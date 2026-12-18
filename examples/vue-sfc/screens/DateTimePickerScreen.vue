<script setup lang="ts">
import { computed, ref } from 'vue';
import { Platform } from '@symbiote-native/vue';
import Picker from '../scratch/generated/datetimepicker';
import ActionButton from '../components/ActionButton.vue';
import PackagePanel from './PackagePanel.vue';
import PackageCardHeader from './PackageCardHeader.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

import PackageChip from './PackageChip.vue';
const modes = ['date', 'time'] as const;
const initial = new Date(2026, 0, 1, 12);
const inline = Platform.select({ ios: true, default: false });
const accent = LINE_COLOR[NAV_LINE.Presentation];
const mode = ref<(typeof modes)[number]>('date');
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

function show(next: (typeof modes)[number]) {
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
  <PackagePanel
    :route="ROUTE_NAME.DateTimePicker"
    title="Date and time"
    body="Choose a date or time on the native spinner. Reset restores January 1, 2026 at noon."
  >
    <PackageCardHeader
      eyebrow="CONTROLLED VALUE"
      title="Selected timestamp"
      :pill-text="mode.toUpperCase()"
      :pill-color="accent"
    />
    <view class="pkg-metric-row">
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">
          DATE
        </text>
        <text
          class="pkg-metric-value"
          :numberOfLines="1"
          testID="date-value"
        >
          {{ day }}
        </text>
      </view>
      <view class="pkg-metric-tile">
        <text class="pkg-eyebrow">
          TIME
        </text>
        <text
          class="pkg-metric-value"
          testID="time-value"
        >
          {{ time }}
        </text>
      </view>
    </view>
    <view class="pkg-control-group">
      <text class="pkg-eyebrow">
        MODE
      </text>
      <view class="pkg-actions">
        <PackageChip
          v-for="item in modes"
          :key="item"
          :testID="item + '-show'"
          :label="item === 'date' ? 'Date' : 'Time'"
          :is-selected="mode === item"
          @press="show(item)"
        />
      </view>
    </view>
    <view
      v-if="visible"
      class="pkg-stage"
    >
      <Picker
        :key="mode"
        :value="value"
        :mode="mode"
        display="spinner"
        themeVariant="dark"
        textColor="#ffffff"
        :accentColor="accent"
        :on-value-change="select"
        :on-dismiss="dismiss"
      />
    </view>
    <ActionButton
      :color="LINE_COLOR[NAV_LINE.Routing]"
      title="Reset to 2026-01-01 12:00"
      testID="date-reset"
      :on-press="
        () => {
          value = initial;
        }
      "
    />
  </PackagePanel>
</template>
