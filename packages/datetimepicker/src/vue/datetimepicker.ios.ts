import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h } from '@vue/runtime-core';
import '../core/picker';
const RNDateTimePicker = "RNDateTimePicker";
import { dateToMilliseconds, sharedPropsValidation, warnIfOnChangeIsUsed } from '../core/utils';
import { IOS_DISPLAY, EVENT_TYPE_SET, EVENT_TYPE_DISMISSED, IOS_MODE } from '../core/constants';
import { Platform } from "@symbiote-native/vue";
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
const Picker = defineComponent((props: IOSNativeProps, {
  slots
}) => {
  runEffect(() => {
    sharedPropsValidation({
      value: props.value,
      timeZoneOffsetInMinutes: props.timeZoneOffsetInMinutes,
      timeZoneName: props.timeZoneName,
      minimumDate: props.minimumDate,
      maximumDate: props.maximumDate
    });
  }, [() => props.value, () => props.timeZoneOffsetInMinutes, () => props.timeZoneName, () => props.minimumDate, () => props.maximumDate]);
  runEffect(() => {
    warnIfOnChangeIsUsed(props.onChange);
  }, [() => props.onChange]);
  const display = computed(() => getDisplaySafe(props.display === undefined ? IOS_DISPLAY.default : props.display));
  const _onChange = (event: NativeEventIOS) => {
    const timestamp = event.nativeEvent.timestamp;
    const date = timestamp === undefined ? undefined : new Date(timestamp);
    if (props.onValueChange && date) {
      props.onValueChange(event, date);
    } else if (props.onChange) {
      const unifiedEvent: DateTimePickerEvent = {
        ...event,
        type: EVENT_TYPE_SET
      };
      props.onChange(unifiedEvent, date);
    }
  };
  const onDismiss = () => {
    if (props.onDismiss) {
      props.onDismiss();
    } else {
      props.onChange?.({
        type: EVENT_TYPE_DISMISSED,
        nativeEvent: {
          timestamp: props.value.getTime(),
          utcOffset: 0
        }
      }, props.value);
    }
  };
  return () => h(RNDateTimePicker, {
    date: dateToMilliseconds(props.value),
    locale: props.locale !== null && props.locale !== '' ? props.locale : undefined,
    maximumDate: dateToMilliseconds(props.maximumDate),
    minimumDate: dateToMilliseconds(props.minimumDate),
    mode: props.mode === undefined ? IOS_MODE.date : props.mode,
    minuteInterval: props.minuteInterval,
    timeZoneOffsetInMinutes: props.timeZoneOffsetInMinutes,
    timeZoneName: props.timeZoneName,
    onChange: _onChange,
    onPickerDismiss: onDismiss,
    textColor: props.textColor,
    accentColor: props.accentColor,
    themeVariant: props.themeVariant,
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    displayIOS: display.value,
    enabled: (props.disabled === undefined ? false : props.disabled) !== true
  }, [slots.default?.()]);
}, {
  name: "Picker",
  props: ["value", "locale", "maximumDate", "minimumDate", "minuteInterval", "timeZoneOffsetInMinutes", "timeZoneName", "textColor", "accentColor", "themeVariant", "onChange", "onValueChange", "onDismiss", "mode", "display", "disabled"]
});
export default Picker;
