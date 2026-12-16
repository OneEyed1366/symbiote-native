<script setup lang="ts">
import { computed, useAttrs } from 'vue';
import { runEffect } from './effect';
import { ANDROID_DISPLAY } from './constants';
import { ANDROID_MODE } from './constants';
import { DateTimePickerAndroid } from './DateTimePickerAndroid';
import { validateAndroidProps } from './androidUtils';
import type { AndroidNativeProps } from './types';

defineOptions({ render: () => null });
const {
  mode: _modeProp,
  display: _displayProp = undefined,
  value,
  onChange = undefined,
  onValueChange = undefined,
  is24Hour = undefined,
  minimumDate = undefined,
  maximumDate = undefined,
  minuteInterval = undefined,
  onDismiss = undefined,
  onNeutralButtonPress = undefined,
  onError = undefined,
  timeZoneOffsetInMinutes = undefined,
  timeZoneName = undefined,
  positiveButton = undefined,
  negativeButton = undefined,
  neutralButton = undefined,
  testID = undefined,
  firstDayOfWeek = undefined,
  title = undefined,
  initialInputMode = undefined,
  design = undefined,
  fullscreen = undefined,
  startOnYearSelection = undefined
} = defineProps<{
  mode: AndroidNativeProps["mode"];
  display?: AndroidNativeProps["display"];
  value: AndroidNativeProps["value"];
  onChange?: AndroidNativeProps["onChange"];
  onValueChange?: AndroidNativeProps["onValueChange"];
  is24Hour?: AndroidNativeProps["is24Hour"];
  minimumDate?: AndroidNativeProps["minimumDate"];
  maximumDate?: AndroidNativeProps["maximumDate"];
  minuteInterval?: AndroidNativeProps["minuteInterval"];
  onDismiss?: AndroidNativeProps["onDismiss"];
  onNeutralButtonPress?: AndroidNativeProps["onNeutralButtonPress"];
  onError?: AndroidNativeProps["onError"];
  timeZoneOffsetInMinutes?: AndroidNativeProps["timeZoneOffsetInMinutes"];
  timeZoneName?: AndroidNativeProps["timeZoneName"];
  positiveButton?: AndroidNativeProps["positiveButton"];
  negativeButton?: AndroidNativeProps["negativeButton"];
  neutralButton?: AndroidNativeProps["neutralButton"];
  testID?: AndroidNativeProps["testID"];
  firstDayOfWeek?: AndroidNativeProps["firstDayOfWeek"];
  title?: AndroidNativeProps["title"];
  initialInputMode?: AndroidNativeProps["initialInputMode"];
  design?: AndroidNativeProps["design"];
  fullscreen?: AndroidNativeProps["fullscreen"];
  startOnYearSelection?: AndroidNativeProps["startOnYearSelection"];
}>();
const props = useAttrs();
runEffect(() => {
  validateAndroidProps({
    ...props,
    mode: _modeProp,
    display: _displayProp,
    value: value,
    onChange: onChange,
    onValueChange: onValueChange,
    is24Hour: is24Hour,
    minimumDate: minimumDate,
    maximumDate: maximumDate,
    minuteInterval: minuteInterval,
    onDismiss: onDismiss,
    onNeutralButtonPress: onNeutralButtonPress,
    onError: onError,
    timeZoneOffsetInMinutes: timeZoneOffsetInMinutes,
    timeZoneName: timeZoneName,
    positiveButton: positiveButton,
    negativeButton: negativeButton,
    neutralButton: neutralButton,
    testID: testID,
    firstDayOfWeek: firstDayOfWeek,
    title: title,
    initialInputMode: initialInputMode,
    design: design,
    fullscreen: fullscreen,
    startOnYearSelection: startOnYearSelection
  });
}, [() => props, () => _modeProp, () => _displayProp, () => value, () => onChange, () => onValueChange, () => is24Hour, () => minimumDate, () => maximumDate, () => minuteInterval, () => onDismiss, () => onNeutralButtonPress, () => onError, () => timeZoneOffsetInMinutes, () => timeZoneName, () => positiveButton, () => negativeButton, () => neutralButton, () => testID, () => firstDayOfWeek, () => title, () => initialInputMode, () => design, () => fullscreen, () => startOnYearSelection]);
const mode = computed(() => _modeProp === undefined ? ANDROID_MODE.date : _modeProp);
const display = computed(() => _displayProp === undefined ? ANDROID_DISPLAY.default : _displayProp);
const valueTimestamp = computed(() => value.getTime());
runEffect(() => {
  return () => DateTimePickerAndroid.dismiss(mode.value, design);
}, [() => mode.value, () => design]);
runEffect(function showOrUpdatePicker() {
  const params = {
    mode: mode.value,
    value: new Date(valueTimestamp.value),
    display: display.value,
    is24Hour,
    minimumDate,
    maximumDate,
    minuteInterval,
    timeZoneOffsetInMinutes,
    timeZoneName,
    onValueChange,
    onDismiss,
    onNeutralButtonPress,
    onError,
    onChange,
    positiveButton,
    negativeButton,
    neutralButton,
    testID,
    firstDayOfWeek,
    title,
    initialInputMode,
    design,
    fullscreen,
    startOnYearSelection
  };
  DateTimePickerAndroid.open(params);
}, [() => onChange, () => onValueChange, () => onDismiss, () => onNeutralButtonPress, () => valueTimestamp.value, () => mode.value, () => design]);
</script>
