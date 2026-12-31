import { createElement } from "react";
import '../core/picker';
const RNDateTimePicker = "RNDateTimePicker";
import { dateToMilliseconds, sharedPropsValidation, warnIfOnChangeIsUsed } from '../core/utils';
import { IOS_DISPLAY, EVENT_TYPE_SET, EVENT_TYPE_DISMISSED, IOS_MODE } from '../core/constants';
import * as React from 'react';
import { Platform } from "@symbiote-native/react";
import type { DateTimePickerEvent, NativeEventIOS, IOSNativeProps, IOSDisplay } from '../core/types';
const getDisplaySafe = (display: IOSDisplay): IOSDisplay => {
  const majorVersionIOS = parseInt(String(Platform.Version), 10);
  if (display === IOS_DISPLAY.inline && majorVersionIOS < 14) {
    return IOS_DISPLAY.spinner;
  }
  if (majorVersionIOS < 14) {
    return IOS_DISPLAY.spinner;
  }
  return display;
};
export default function Picker({
  value,
  locale,
  maximumDate,
  minimumDate,
  minuteInterval,
  timeZoneOffsetInMinutes,
  timeZoneName,
  textColor,
  accentColor,
  themeVariant,
  onChange,
  onValueChange,
  onDismiss: onDismissProp,
  mode = IOS_MODE.date,
  display: providedDisplay = IOS_DISPLAY.default,
  disabled = false,
  ...other
}: IOSNativeProps): React.ReactNode {
  sharedPropsValidation({
    value,
    timeZoneOffsetInMinutes,
    timeZoneName,
    minimumDate,
    maximumDate
  });
  warnIfOnChangeIsUsed(onChange);
  const _onChange = (event: NativeEventIOS) => {
    const timestamp = event.nativeEvent.timestamp;
    const date = timestamp === undefined ? undefined : new Date(timestamp);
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
      onChange?.({
        type: EVENT_TYPE_DISMISSED,
        nativeEvent: {
          timestamp: value.getTime(),
          utcOffset: 0
        }
      }, value);
    }
  };
  return createElement(RNDateTimePicker, {
    ...other,
    date: dateToMilliseconds(value),
    locale: locale !== null && locale !== '' ? locale : undefined,
    maximumDate: dateToMilliseconds(maximumDate),
    minimumDate: dateToMilliseconds(minimumDate),
    mode: mode,
    minuteInterval: minuteInterval,
    timeZoneOffsetInMinutes: timeZoneOffsetInMinutes,
    timeZoneName: timeZoneName,
    onChange: _onChange,
    onPickerDismiss: onDismiss,
    textColor: textColor,
    accentColor: accentColor,
    themeVariant: themeVariant,
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    displayIOS: getDisplaySafe(providedDisplay),
    enabled: disabled !== true
  });
}
