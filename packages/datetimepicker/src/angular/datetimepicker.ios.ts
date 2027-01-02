import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import { SymbioteHostPropsDirective } from '@symbiote-native/angular';
import '../core/picker';
import {
  dateToMilliseconds,
  sharedPropsValidation,
  warnIfOnChangeIsUsed,
} from '../core/utils';
import {
  IOS_DISPLAY,
  EVENT_TYPE_SET,
  EVENT_TYPE_DISMISSED,
  IOS_MODE,
} from '../core/constants';
import { Platform } from '@symbiote-native/angular';
import type {
  DateTimePickerEvent,
  NativeEventIOS,
  IOSNativeProps,
  IOSDisplay,
} from '../core/types';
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
function setupPicker(_inputs: Signal<Partial<IOSNativeProps>>) {
  const _bound = computed(() => {
    const {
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
    } = _inputs();
    return {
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
      onDismissProp,
      mode,
      providedDisplay,
      disabled,
      other,
    };
  });
  const value = computed(() => PortedElement.required(_bound().value, 'value'));
  const locale = computed(() => _bound().locale);
  const maximumDate = computed(() => _bound().maximumDate);
  const minimumDate = computed(() => _bound().minimumDate);
  const minuteInterval = computed(() => _bound().minuteInterval);
  const timeZoneOffsetInMinutes = computed(
    () => _bound().timeZoneOffsetInMinutes,
  );
  const timeZoneName = computed(() => _bound().timeZoneName);
  const textColor = computed(() => _bound().textColor);
  const accentColor = computed(() => _bound().accentColor);
  const themeVariant = computed(() => _bound().themeVariant);
  const onChange = computed(() => _bound().onChange);
  const onValueChange = computed(() => _bound().onValueChange);
  const onDismissProp = computed(() => _bound().onDismissProp);
  const mode = computed(() => _bound().mode);
  const providedDisplay = computed(() => _bound().providedDisplay);
  const disabled = computed(() => _bound().disabled);
  const other = computed(() => _bound().other);
  runEffect(() => {
    sharedPropsValidation({
      value: value(),
      timeZoneOffsetInMinutes: timeZoneOffsetInMinutes(),
      timeZoneName: timeZoneName(),
      minimumDate: minimumDate(),
      maximumDate: maximumDate(),
    });
  }, [
    () => value(),
    () => timeZoneOffsetInMinutes(),
    () => timeZoneName(),
    () => minimumDate(),
    () => maximumDate(),
  ]);
  runEffect(() => {
    warnIfOnChangeIsUsed(onChange());
  }, [() => onChange()]);
  const display = computed(() => getDisplaySafe(providedDisplay()));
  const _onChange = (event: NativeEventIOS) => {
    const _onChange2 = onChange();
    const _onValueChange = onValueChange();
    const timestamp = event.nativeEvent.timestamp;
    const date = timestamp === undefined ? undefined : new Date(timestamp);
    if (_onValueChange && date) {
      _onValueChange(event, date);
    } else if (_onChange2) {
      const unifiedEvent: DateTimePickerEvent = {
        ...event,
        type: EVENT_TYPE_SET,
      };
      _onChange2(unifiedEvent, date);
    }
  };
  const onDismiss = () => {
    const _value = value();
    const _onChange3 = onChange();
    const _onDismissProp = onDismissProp();
    if (_onDismissProp) {
      _onDismissProp();
    } else {
      _onChange3?.(
          {
            type: EVENT_TYPE_DISMISSED,
            nativeEvent: {
              timestamp: _value.getTime(),
              utcOffset: 0,
            },
          },
          _value,
        );
    }
  };
  return {
    nativeProps: computed(() => {
      const _locale = locale();
      return {
        ...other(),
        date: dateToMilliseconds(value()),
        locale: _locale !== null && _locale !== '' ? _locale : undefined,
        maximumDate: dateToMilliseconds(maximumDate()),
        minimumDate: dateToMilliseconds(minimumDate()),
        mode: mode(),
        minuteInterval: minuteInterval(),
        timeZoneOffsetInMinutes: timeZoneOffsetInMinutes(),
        timeZoneName: timeZoneName(),
        onChange: _onChange,
        onPickerDismiss: onDismiss,
        textColor: textColor(),
        accentColor: accentColor(),
        themeVariant: themeVariant(),
        onStartShouldSetResponder: () => true,
        onResponderTerminationRequest: () => false,
        displayIOS: display(),
        enabled: disabled() !== true,
      };
    }),
  };
}
@Component({
  selector: 'Picker',
  standalone: true,
  imports: [SymbioteHostPropsDirective],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<RNDateTimePicker [symbioteHostProps]="scope.nativeProps()"><ng-content /></RNDateTimePicker>',
})
class Picker extends PortedElement<
  IOSNativeProps,
  ReturnType<typeof setupPicker>
> {
  @Input({
    required: true,
  })
  value?: IOSNativeProps['value'] = undefined;
  @Input()
  onChange?: IOSNativeProps['onChange'] = undefined;
  @Input()
  onValueChange?: IOSNativeProps['onValueChange'] = undefined;
  @Input()
  onDismiss?: IOSNativeProps['onDismiss'] = undefined;
  @Input()
  onNeutralButtonPress?: IOSNativeProps['onNeutralButtonPress'] = undefined;
  @Input()
  maximumDate?: IOSNativeProps['maximumDate'] = undefined;
  @Input()
  minimumDate?: IOSNativeProps['minimumDate'] = undefined;
  @Input()
  timeZoneName?: IOSNativeProps['timeZoneName'] = undefined;
  @Input()
  locale?: IOSNativeProps['locale'] = undefined;
  @Input()
  minuteInterval?: IOSNativeProps['minuteInterval'] = undefined;
  @Input()
  mode?: IOSNativeProps['mode'] = undefined;
  @Input()
  timeZoneOffsetInMinutes?: IOSNativeProps['timeZoneOffsetInMinutes'] =
    undefined;
  @Input()
  textColor?: IOSNativeProps['textColor'] = undefined;
  @Input()
  accentColor?: IOSNativeProps['accentColor'] = undefined;
  @Input()
  themeVariant?: IOSNativeProps['themeVariant'] = undefined;
  @Input()
  display?: IOSNativeProps['display'] = undefined;
  @Input()
  disabled?: IOSNativeProps['disabled'] = undefined;
  protected readonly setup = setupPicker;
}
export default Picker;
