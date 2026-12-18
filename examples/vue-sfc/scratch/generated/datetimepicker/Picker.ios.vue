<script setup lang="ts">
import { computed } from 'vue';
import { runEffect } from './effect';
import { EVENT_TYPE_DISMISSED } from './constants';
import { EVENT_TYPE_SET } from './constants';
import { IOS_DISPLAY } from './constants';
import { IOS_MODE } from './constants';
import './picker';
import { dateToMilliseconds } from './utils';
import { sharedPropsValidation } from './utils';
import { warnIfOnChangeIsUsed } from './utils';
import { getDisplaySafe } from './datetimepicker.ios';
import type { DateTimePickerEvent } from './types';
import type { IOSNativeProps } from './types';
import type { NativeEventIOS } from './types';

const {
  value,
  locale = undefined,
  maximumDate = undefined,
  minimumDate = undefined,
  minuteInterval = undefined,
  timeZoneOffsetInMinutes = undefined,
  timeZoneName = undefined,
  textColor = undefined,
  accentColor = undefined,
  themeVariant = undefined,
  onChange = undefined,
  onValueChange = undefined,
  onDismiss: onDismissProp = undefined,
  mode = IOS_MODE.date,
  display: providedDisplay = IOS_DISPLAY.default,
  disabled = false
} = defineProps<{
  value: IOSNativeProps["value"];
  locale?: IOSNativeProps["locale"];
  maximumDate?: IOSNativeProps["maximumDate"];
  minimumDate?: IOSNativeProps["minimumDate"];
  minuteInterval?: IOSNativeProps["minuteInterval"];
  timeZoneOffsetInMinutes?: IOSNativeProps["timeZoneOffsetInMinutes"];
  timeZoneName?: IOSNativeProps["timeZoneName"];
  textColor?: IOSNativeProps["textColor"];
  accentColor?: IOSNativeProps["accentColor"];
  themeVariant?: IOSNativeProps["themeVariant"];
  onChange?: IOSNativeProps["onChange"];
  onValueChange?: IOSNativeProps["onValueChange"];
  onDismiss?: IOSNativeProps["onDismiss"];
  mode?: IOSNativeProps["mode"];
  display?: IOSNativeProps["display"];
  disabled?: IOSNativeProps["disabled"];
}>();
runEffect(() => {
  sharedPropsValidation({
    value,
    timeZoneOffsetInMinutes,
    timeZoneName,
    minimumDate,
    maximumDate
  });
}, [() => value, () => timeZoneOffsetInMinutes, () => timeZoneName, () => minimumDate, () => maximumDate]);
runEffect(() => {
  warnIfOnChangeIsUsed(onChange);
}, [() => onChange]);
const display = computed(() => getDisplaySafe(providedDisplay));
const _onChange = (event: NativeEventIOS) => {
  const timestamp = event.nativeEvent.timestamp;
  const date = timestamp !== undefined ? new Date(timestamp) : undefined;
  if (onValueChange && date) {
    onValueChange(event, date);
  } else if (onChange) {
    const unifiedEvent: DateTimePickerEvent = {
      ...event,
      type: EVENT_TYPE_SET
    };
    onChange(unifiedEvent, date);
  }
};
const onDismiss = () => {
  if (onDismissProp) {
    onDismissProp();
  } else {
    onChange && onChange({
      type: EVENT_TYPE_DISMISSED,
      nativeEvent: {
        timestamp: value.getTime(),
        utcOffset: 0
      }
    }, value);
  }
};
const _nativeView2 = "RNDateTimePicker";
const onStartShouldSetResponder = () => true;
const onResponderTerminationRequest = () => false;
</script>

<template>
  <component :is="_nativeView2" :date="dateToMilliseconds(value)" :locale="locale !== null && locale !== '' ? locale : undefined" :maximumDate="dateToMilliseconds(maximumDate)" :minimumDate="dateToMilliseconds(minimumDate)" :mode="mode" :minuteInterval="minuteInterval" :timeZoneOffsetInMinutes="timeZoneOffsetInMinutes" :timeZoneName="timeZoneName" @change="_onChange" @picker-dismiss="onDismiss" :textColor="textColor" :accentColor="accentColor" :themeVariant="themeVariant" @start-should-set-responder="onStartShouldSetResponder" @responder-termination-request="onResponderTerminationRequest" :displayIOS="display" :enabled="disabled !== true">
    <slot />
  </component>
</template>
