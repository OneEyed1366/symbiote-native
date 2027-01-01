import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent } from '@vue/runtime-core';
import { ANDROID_DISPLAY, ANDROID_MODE } from '../core/constants';
import type { AndroidNativeProps } from '../core/types';
import { validateAndroidProps } from '../core/androidUtils';
import { DateTimePickerAndroid } from './DateTimePickerAndroid';
const RNDateTimePickerAndroid = defineComponent((props: AndroidNativeProps, {
  slots
}) => {
  runEffect(() => {
    validateAndroidProps({
      ...props,
      mode: props.mode,
      display: props.display,
      value: props.value,
      onChange: props.onChange,
      onValueChange: props.onValueChange,
      is24Hour: props.is24Hour,
      minimumDate: props.minimumDate,
      maximumDate: props.maximumDate,
      minuteInterval: props.minuteInterval,
      onDismiss: props.onDismiss,
      onNeutralButtonPress: props.onNeutralButtonPress,
      onError: props.onError,
      timeZoneOffsetInMinutes: props.timeZoneOffsetInMinutes,
      timeZoneName: props.timeZoneName,
      positiveButton: props.positiveButton,
      negativeButton: props.negativeButton,
      neutralButton: props.neutralButton,
      testID: props.testID,
      firstDayOfWeek: props.firstDayOfWeek,
      title: props.title,
      initialInputMode: props.initialInputMode,
      design: props.design,
      fullscreen: props.fullscreen,
      startOnYearSelection: props.startOnYearSelection
    });
  }, [() => props, () => props.mode, () => props.display, () => props.value, () => props.onChange, () => props.onValueChange, () => props.is24Hour, () => props.minimumDate, () => props.maximumDate, () => props.minuteInterval, () => props.onDismiss, () => props.onNeutralButtonPress, () => props.onError, () => props.timeZoneOffsetInMinutes, () => props.timeZoneName, () => props.positiveButton, () => props.negativeButton, () => props.neutralButton, () => props.testID, () => props.firstDayOfWeek, () => props.title, () => props.initialInputMode, () => props.design, () => props.fullscreen, () => props.startOnYearSelection]);
  const mode = computed(() => props.mode === undefined ? ANDROID_MODE.date : props.mode);
  const display = computed(() => props.display === undefined ? ANDROID_DISPLAY.default : props.display);
  const valueTimestamp = computed(() => props.value.getTime());
  runEffect(() => {
    return () => DateTimePickerAndroid.dismiss(mode.value, props.design);
  }, [() => mode.value, () => props.design]);
  runEffect(function showOrUpdatePicker() {
    const params = {
      mode: mode.value,
      value: new Date(valueTimestamp.value),
      display: display.value,
      is24Hour: props.is24Hour,
      minimumDate: props.minimumDate,
      maximumDate: props.maximumDate,
      minuteInterval: props.minuteInterval,
      timeZoneOffsetInMinutes: props.timeZoneOffsetInMinutes,
      timeZoneName: props.timeZoneName,
      onValueChange: props.onValueChange,
      onDismiss: props.onDismiss,
      onNeutralButtonPress: props.onNeutralButtonPress,
      onError: props.onError,
      onChange: props.onChange,
      positiveButton: props.positiveButton,
      negativeButton: props.negativeButton,
      neutralButton: props.neutralButton,
      testID: props.testID,
      firstDayOfWeek: props.firstDayOfWeek,
      title: props.title,
      initialInputMode: props.initialInputMode,
      design: props.design,
      fullscreen: props.fullscreen,
      startOnYearSelection: props.startOnYearSelection
    };
    DateTimePickerAndroid.open(params);
  }, [() => props.onChange, () => props.onValueChange, () => props.onDismiss, () => props.onNeutralButtonPress, () => valueTimestamp.value, () => mode.value, () => props.design]);
  return () => null;
}, {
  name: "RNDateTimePickerAndroid",
  props: ["mode", "display", "value", "onChange", "onValueChange", "is24Hour", "minimumDate", "maximumDate", "minuteInterval", "onDismiss", "onNeutralButtonPress", "onError", "timeZoneOffsetInMinutes", "timeZoneName", "positiveButton", "negativeButton", "neutralButton", "testID", "firstDayOfWeek", "title", "initialInputMode", "design", "fullscreen", "startOnYearSelection"]
});
export default RNDateTimePickerAndroid;
