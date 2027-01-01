<script lang="ts">
  import { asChild } from '@symbiote-native/svelte/port-runtime';
  import { mergeProps } from '@symbiote-native/svelte/port-runtime';
  import { runEffect } from '@symbiote-native/svelte/port-runtime';
  import { ANDROID_DISPLAY } from '../core/constants';
  import { ANDROID_MODE } from '../core/constants';
  import { DateTimePickerAndroid } from './DateTimePickerAndroid.android';
  import { validateAndroidProps } from '../core/androidUtils';
  import type { AndroidNativeProps } from '../core/types';

  let {
    mode: _modeProp,
    display: _displayProp,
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
    startOnYearSelection,
    ...props
  }: AndroidNativeProps = $props();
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
      startOnYearSelection: startOnYearSelection,
    });
  }, [
    () => props,
    () => _modeProp,
    () => _displayProp,
    () => value,
    () => onChange,
    () => onValueChange,
    () => is24Hour,
    () => minimumDate,
    () => maximumDate,
    () => minuteInterval,
    () => onDismiss,
    () => onNeutralButtonPress,
    () => onError,
    () => timeZoneOffsetInMinutes,
    () => timeZoneName,
    () => positiveButton,
    () => negativeButton,
    () => neutralButton,
    () => testID,
    () => firstDayOfWeek,
    () => title,
    () => initialInputMode,
    () => design,
    () => fullscreen,
    () => startOnYearSelection,
  ]);
  const mode = $derived.by(() =>
    _modeProp === undefined ? ANDROID_MODE.date : _modeProp,
  );
  const display = $derived.by(() =>
    _displayProp === undefined ? ANDROID_DISPLAY.default : _displayProp,
  );
  const valueTimestamp = $derived.by(() => value.getTime());
  runEffect(() => {
    return () => DateTimePickerAndroid.dismiss(mode, design);
  }, [() => mode, () => design]);
  runEffect(
    function showOrUpdatePicker() {
      const params = {
        mode: mode,
        value: new Date(valueTimestamp),
        display: display,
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
        startOnYearSelection,
      };
      DateTimePickerAndroid.open(params);
    },
    [
      () => onChange,
      () => onValueChange,
      () => onDismiss,
      () => onNeutralButtonPress,
      () => valueTimestamp,
      () => mode,
      () => design,
    ],
  );
  asChild(
    mergeProps(props, {
      get mode() {
        return _modeProp;
      },
      get display() {
        return _displayProp;
      },
      get value() {
        return value;
      },
      get onChange() {
        return onChange;
      },
      get onValueChange() {
        return onValueChange;
      },
      get is24Hour() {
        return is24Hour;
      },
      get minimumDate() {
        return minimumDate;
      },
      get maximumDate() {
        return maximumDate;
      },
      get minuteInterval() {
        return minuteInterval;
      },
      get onDismiss() {
        return onDismiss;
      },
      get onNeutralButtonPress() {
        return onNeutralButtonPress;
      },
      get onError() {
        return onError;
      },
      get timeZoneOffsetInMinutes() {
        return timeZoneOffsetInMinutes;
      },
      get timeZoneName() {
        return timeZoneName;
      },
      get positiveButton() {
        return positiveButton;
      },
      get negativeButton() {
        return negativeButton;
      },
      get neutralButton() {
        return neutralButton;
      },
      get testID() {
        return testID;
      },
      get firstDayOfWeek() {
        return firstDayOfWeek;
      },
      get title() {
        return title;
      },
      get initialInputMode() {
        return initialInputMode;
      },
      get design() {
        return design;
      },
      get fullscreen() {
        return fullscreen;
      },
      get startOnYearSelection() {
        return startOnYearSelection;
      },
    }),
  );
</script>
