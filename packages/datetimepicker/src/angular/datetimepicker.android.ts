import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  computed,
  forwardRef,
} from '@angular/core';
import type { Signal } from '@angular/core';
import { ANDROID_DISPLAY, ANDROID_MODE } from '../core/constants';
import type { AndroidNativeProps } from '../core/types';
import { validateAndroidProps } from '../core/androidUtils';
import { DateTimePickerAndroid } from './DateTimePickerAndroid';
function setupRNDateTimePickerAndroid(
  _inputs: Signal<Partial<AndroidNativeProps>>,
) {
  const _bound = computed(() => {
    const {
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
    } = _inputs();
    return {
      _modeProp,
      _displayProp,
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
      props,
    };
  });
  const _modeProp = computed(() =>
    PortedHeadless.required(_bound()._modeProp, 'mode'),
  );
  const _displayProp = computed(() => _bound()._displayProp);
  const value = computed(() =>
    PortedHeadless.required(_bound().value, 'value'),
  );
  const onChange = computed(() => _bound().onChange);
  const onValueChange = computed(() => _bound().onValueChange);
  const is24Hour = computed(() => _bound().is24Hour);
  const minimumDate = computed(() => _bound().minimumDate);
  const maximumDate = computed(() => _bound().maximumDate);
  const minuteInterval = computed(() => _bound().minuteInterval);
  const onDismiss = computed(() => _bound().onDismiss);
  const onNeutralButtonPress = computed(() => _bound().onNeutralButtonPress);
  const onError = computed(() => _bound().onError);
  const timeZoneOffsetInMinutes = computed(
    () => _bound().timeZoneOffsetInMinutes,
  );
  const timeZoneName = computed(() => _bound().timeZoneName);
  const positiveButton = computed(() => _bound().positiveButton);
  const negativeButton = computed(() => _bound().negativeButton);
  const neutralButton = computed(() => _bound().neutralButton);
  const testID = computed(() => _bound().testID);
  const firstDayOfWeek = computed(() => _bound().firstDayOfWeek);
  const title = computed(() => _bound().title);
  const initialInputMode = computed(() => _bound().initialInputMode);
  const design = computed(() => _bound().design);
  const fullscreen = computed(() => _bound().fullscreen);
  const startOnYearSelection = computed(() => _bound().startOnYearSelection);
  const props = computed(() => _bound().props);
  runEffect(() => {
    validateAndroidProps({
      ...props(),
      mode: _modeProp(),
      display: _displayProp(),
      value: value(),
      onChange: onChange(),
      onValueChange: onValueChange(),
      is24Hour: is24Hour(),
      minimumDate: minimumDate(),
      maximumDate: maximumDate(),
      minuteInterval: minuteInterval(),
      onDismiss: onDismiss(),
      onNeutralButtonPress: onNeutralButtonPress(),
      onError: onError(),
      timeZoneOffsetInMinutes: timeZoneOffsetInMinutes(),
      timeZoneName: timeZoneName(),
      positiveButton: positiveButton(),
      negativeButton: negativeButton(),
      neutralButton: neutralButton(),
      testID: testID(),
      firstDayOfWeek: firstDayOfWeek(),
      title: title(),
      initialInputMode: initialInputMode(),
      design: design(),
      fullscreen: fullscreen(),
      startOnYearSelection: startOnYearSelection(),
    });
  }, [
    () => props(),
    () => _modeProp(),
    () => _displayProp(),
    () => value(),
    () => onChange(),
    () => onValueChange(),
    () => is24Hour(),
    () => minimumDate(),
    () => maximumDate(),
    () => minuteInterval(),
    () => onDismiss(),
    () => onNeutralButtonPress(),
    () => onError(),
    () => timeZoneOffsetInMinutes(),
    () => timeZoneName(),
    () => positiveButton(),
    () => negativeButton(),
    () => neutralButton(),
    () => testID(),
    () => firstDayOfWeek(),
    () => title(),
    () => initialInputMode(),
    () => design(),
    () => fullscreen(),
    () => startOnYearSelection(),
  ]);
  const mode = computed(() => {
    const _modeProp2 = _modeProp();
    return _modeProp2 === undefined ? ANDROID_MODE.date : _modeProp2;
  });
  const display = computed(() => {
    const _displayProp2 = _displayProp();
    return _displayProp2 === undefined
      ? ANDROID_DISPLAY.default
      : _displayProp2;
  });
  const valueTimestamp = computed(() => value().getTime());
  runEffect(() => {
    return () => DateTimePickerAndroid.dismiss(mode(), design());
  }, [() => mode(), () => design()]);
  runEffect(
    function showOrUpdatePicker() {
      const params = {
        mode: mode(),
        value: new Date(valueTimestamp()),
        display: display(),
        is24Hour: is24Hour(),
        minimumDate: minimumDate(),
        maximumDate: maximumDate(),
        minuteInterval: minuteInterval(),
        timeZoneOffsetInMinutes: timeZoneOffsetInMinutes(),
        timeZoneName: timeZoneName(),
        onValueChange: onValueChange(),
        onDismiss: onDismiss(),
        onNeutralButtonPress: onNeutralButtonPress(),
        onError: onError(),
        onChange: onChange(),
        positiveButton: positiveButton(),
        negativeButton: negativeButton(),
        neutralButton: neutralButton(),
        testID: testID(),
        firstDayOfWeek: firstDayOfWeek(),
        title: title(),
        initialInputMode: initialInputMode(),
        design: design(),
        fullscreen: fullscreen(),
        startOnYearSelection: startOnYearSelection(),
      };
      DateTimePickerAndroid.open(params);
    },
    [
      () => onChange(),
      () => onValueChange(),
      () => onDismiss(),
      () => onNeutralButtonPress(),
      () => valueTimestamp(),
      () => mode(),
      () => design(),
    ],
  );
  return {};
}
@Component({
  selector: 'RNDateTimePickerAndroid',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => RNDateTimePickerAndroid),
    },
  ],
  template: '',
})
class RNDateTimePickerAndroid extends PortedHeadless<
  AndroidNativeProps,
  ReturnType<typeof setupRNDateTimePickerAndroid>
> {
  @Input({
    required: true,
  })
  value?: AndroidNativeProps['value'] = undefined;
  @Input()
  onChange?: AndroidNativeProps['onChange'] = undefined;
  @Input()
  onValueChange?: AndroidNativeProps['onValueChange'] = undefined;
  @Input()
  onDismiss?: AndroidNativeProps['onDismiss'] = undefined;
  @Input()
  onNeutralButtonPress?: AndroidNativeProps['onNeutralButtonPress'] = undefined;
  @Input()
  maximumDate?: AndroidNativeProps['maximumDate'] = undefined;
  @Input()
  minimumDate?: AndroidNativeProps['minimumDate'] = undefined;
  @Input()
  timeZoneName?: AndroidNativeProps['timeZoneName'] = undefined;
  @Input()
  is24Hour?: AndroidNativeProps['is24Hour'] = undefined;
  @Input({
    required: true,
  })
  mode?: AndroidNativeProps['mode'] = undefined;
  @Input()
  display?: AndroidNativeProps['display'] = undefined;
  @Input()
  timeZoneOffsetInMinutes?: AndroidNativeProps['timeZoneOffsetInMinutes'] =
    undefined;
  @Input()
  title?: AndroidNativeProps['title'] = undefined;
  @Input()
  fullscreen?: AndroidNativeProps['fullscreen'] = undefined;
  @Input()
  initialInputMode?: AndroidNativeProps['initialInputMode'] = undefined;
  @Input()
  design?: AndroidNativeProps['design'] = undefined;
  @Input()
  startOnYearSelection?: AndroidNativeProps['startOnYearSelection'] = undefined;
  @Input()
  minuteInterval?: AndroidNativeProps['minuteInterval'] = undefined;
  @Input()
  positiveButton?: AndroidNativeProps['positiveButton'] = undefined;
  @Input()
  neutralButton?: AndroidNativeProps['neutralButton'] = undefined;
  @Input()
  negativeButton?: AndroidNativeProps['negativeButton'] = undefined;
  @Input()
  firstDayOfWeek?: AndroidNativeProps['firstDayOfWeek'] = undefined;
  @Input()
  onError?: AndroidNativeProps['onError'] = undefined;
  protected readonly setup = setupRNDateTimePickerAndroid;
}
export default RNDateTimePickerAndroid;
