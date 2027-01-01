import { asChild } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { createMemo, splitProps } from 'solid-js';
import { ANDROID_DISPLAY, ANDROID_MODE } from '../core/constants';
import type { AndroidNativeProps } from '../core/types';
import { validateAndroidProps } from '../core/androidUtils';
import { DateTimePickerAndroid } from './DateTimePickerAndroid';
const RNDateTimePickerAndroid = (_props: AndroidNativeProps) => {
  const [, props] = splitProps(_props, ["mode", "display", "value", "onChange", "onValueChange", "is24Hour", "minimumDate", "maximumDate", "minuteInterval", "onDismiss", "onNeutralButtonPress", "onError", "timeZoneOffsetInMinutes", "timeZoneName", "positiveButton", "negativeButton", "neutralButton", "testID", "firstDayOfWeek", "title", "initialInputMode", "design", "fullscreen", "startOnYearSelection"]);
  runEffect(() => {
    validateAndroidProps({
      ...props,
      mode: _props.mode,
      display: _props.display,
      value: _props.value,
      onChange: _props.onChange,
      onValueChange: _props.onValueChange,
      is24Hour: _props.is24Hour,
      minimumDate: _props.minimumDate,
      maximumDate: _props.maximumDate,
      minuteInterval: _props.minuteInterval,
      onDismiss: _props.onDismiss,
      onNeutralButtonPress: _props.onNeutralButtonPress,
      onError: _props.onError,
      timeZoneOffsetInMinutes: _props.timeZoneOffsetInMinutes,
      timeZoneName: _props.timeZoneName,
      positiveButton: _props.positiveButton,
      negativeButton: _props.negativeButton,
      neutralButton: _props.neutralButton,
      testID: _props.testID,
      firstDayOfWeek: _props.firstDayOfWeek,
      title: _props.title,
      initialInputMode: _props.initialInputMode,
      design: _props.design,
      fullscreen: _props.fullscreen,
      startOnYearSelection: _props.startOnYearSelection
    });
  }, [() => props, () => _props.mode, () => _props.display, () => _props.value, () => _props.onChange, () => _props.onValueChange, () => _props.is24Hour, () => _props.minimumDate, () => _props.maximumDate, () => _props.minuteInterval, () => _props.onDismiss, () => _props.onNeutralButtonPress, () => _props.onError, () => _props.timeZoneOffsetInMinutes, () => _props.timeZoneName, () => _props.positiveButton, () => _props.negativeButton, () => _props.neutralButton, () => _props.testID, () => _props.firstDayOfWeek, () => _props.title, () => _props.initialInputMode, () => _props.design, () => _props.fullscreen, () => _props.startOnYearSelection]);
  const mode = createMemo(() => _props.mode === undefined ? ANDROID_MODE.date : _props.mode);
  const display = createMemo(() => _props.display === undefined ? ANDROID_DISPLAY.default : _props.display);
  const valueTimestamp = createMemo(() => _props.value.getTime());
  runEffect(() => {
    return () => DateTimePickerAndroid.dismiss(mode(), _props.design);
  }, [() => mode(), () => _props.design]);
  runEffect(function showOrUpdatePicker() {
    const params = {
      mode: mode(),
      value: new Date(valueTimestamp()),
      display: display(),
      is24Hour: _props.is24Hour,
      minimumDate: _props.minimumDate,
      maximumDate: _props.maximumDate,
      minuteInterval: _props.minuteInterval,
      timeZoneOffsetInMinutes: _props.timeZoneOffsetInMinutes,
      timeZoneName: _props.timeZoneName,
      onValueChange: _props.onValueChange,
      onDismiss: _props.onDismiss,
      onNeutralButtonPress: _props.onNeutralButtonPress,
      onError: _props.onError,
      onChange: _props.onChange,
      positiveButton: _props.positiveButton,
      negativeButton: _props.negativeButton,
      neutralButton: _props.neutralButton,
      testID: _props.testID,
      firstDayOfWeek: _props.firstDayOfWeek,
      title: _props.title,
      initialInputMode: _props.initialInputMode,
      design: _props.design,
      fullscreen: _props.fullscreen,
      startOnYearSelection: _props.startOnYearSelection
    };
    DateTimePickerAndroid.open(params);
  }, [() => _props.onChange, () => _props.onValueChange, () => _props.onDismiss, () => _props.onNeutralButtonPress, () => valueTimestamp(), () => mode(), () => _props.design]);
  return asChild(_props);
};
export default RNDateTimePickerAndroid;
