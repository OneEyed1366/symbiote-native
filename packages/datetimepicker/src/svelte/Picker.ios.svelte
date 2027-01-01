<script lang="ts">
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import { EVENT_TYPE_DISMISSED } from '../core/constants';
import { EVENT_TYPE_SET } from '../core/constants';
import { IOS_DISPLAY } from '../core/constants';
import { IOS_MODE } from '../core/constants';
import '../core/picker';
import { dateToMilliseconds } from '../core/utils';
import { sharedPropsValidation } from '../core/utils';
import { warnIfOnChangeIsUsed } from '../core/utils';
import { getDisplaySafe } from './datetimepicker.ios';
import type { DateTimePickerEvent } from '../core/types';
import type { IOSNativeProps } from '../core/types';
import type { NativeEventIOS } from '../core/types';

let {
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
  children,
  ...other
}: IOSNativeProps & {
  children?: import("svelte").Snippet;
} = $props();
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
const display = $derived.by(() => getDisplaySafe(providedDisplay));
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
</script>

<svelte:element this={'RNDateTimePicker'} {@attach hostProps({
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
  displayIOS: display,
  enabled: disabled !== true
})}>
  {@render children?.()}
</svelte:element>
