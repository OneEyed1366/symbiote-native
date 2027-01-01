import { ANDROID_DISPLAY, ANDROID_MODE } from '../core/constants';
import { useEffect } from 'react';
import type { AndroidNativeProps } from '../core/types';
import { validateAndroidProps } from '../core/androidUtils';
import { DateTimePickerAndroid } from './DateTimePickerAndroid';
export default function RNDateTimePickerAndroid(props: AndroidNativeProps): null {
  validateAndroidProps(props);
  const {
    mode = ANDROID_MODE.date,
    display = ANDROID_DISPLAY.default,
    value,
    onChange,
    onValueChange,
    is24Hour,
    minimumDate,
    maximumDate,
    minuteInterval,
    onDismiss,
    onNeutralButtonPress,
    onError,
    timeZoneOffsetInMinutes,
    timeZoneName,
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
  } = props;
  const valueTimestamp = value.getTime();
  useEffect(() => {
    return () => {
      DateTimePickerAndroid.dismiss(mode, design);
    };
  }, [mode, design]);
  useEffect(function showOrUpdatePicker() {
    const params = {
      mode,
      value: new Date(valueTimestamp),
      display,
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
  }, [
    onChange,
    onValueChange,
    onDismiss,
    onNeutralButtonPress,
    valueTimestamp,
    mode,
    display,
    is24Hour,
    minimumDate,
    maximumDate,
    minuteInterval,
    timeZoneOffsetInMinutes,
    timeZoneName,
    onError,
    positiveButton,
    negativeButton,
    neutralButton,
    testID,
    firstDayOfWeek,
    title,
    initialInputMode,
    design,
    fullscreen,
    startOnYearSelection,
  ]);
  return null;
}
