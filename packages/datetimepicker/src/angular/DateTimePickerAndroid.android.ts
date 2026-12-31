import {
  DATE_SET_ACTION,
  TIME_SET_ACTION,
  DISMISS_ACTION,
  NEUTRAL_BUTTON_ACTION,
  ANDROID_DISPLAY,
  ANDROID_MODE,
} from '../core/constants';
import invariant from 'invariant';
import type { AndroidNativeProps } from '../core/types';
import {
  getOpenPicker,
  validateAndroidProps,
  materialPickers,
} from '../core/androidUtils';
import defaultPickers from '../core/picker.android';
import {
  createDateTimeSetEvtParams,
  createDismissEvtParams,
  createNeutralEvtParams,
} from '../core/eventCreators';
import { processColor } from '@symbiote-native/angular';
import { warnIfOnChangeIsUsed } from '../core/utils';
import { handlePickerResponse } from '../core/picker-response';
function open(props: AndroidNativeProps) {
  const {
    mode = ANDROID_MODE.date,
    display,
    value: originalValue,
    is24Hour,
    minimumDate,
    maximumDate,
    minuteInterval,
    timeZoneOffsetInMinutes,
    timeZoneName,
    onChange,
    onValueChange,
    onDismiss,
    onNeutralButtonPress,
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
  } = props;
  validateAndroidProps(props);
  warnIfOnChangeIsUsed(onChange);
  invariant(originalValue, 'A date or time must be specified as `value` prop.');
  const presentPicker = async () => {
    try {
      const dialogButtons = {
        positive: {
          ...positiveButton,
          textColor: processColor(positiveButton?.textColor),
        },
        neutral: {
          ...neutralButton,
          textColor: processColor(neutralButton?.textColor),
        },
        negative: {
          ...negativeButton,
          textColor: processColor(negativeButton?.textColor),
        },
      };
      const displayOverride =
        display === ANDROID_DISPLAY.spinner
          ? ANDROID_DISPLAY.spinner
          : ANDROID_DISPLAY.default;
      const openPicker = getOpenPicker(mode, design);
      const _response = await openPicker({
        value: originalValue.getTime(),
        display: displayOverride,
        is24Hour,
        minimumDate,
        maximumDate,
        minuteInterval,
        timeZoneOffsetInMinutes,
        timeZoneName,
        dialogButtons,
        testID,
        firstDayOfWeek,
        title,
        initialInputMode,
        fullscreen,
        startOnYearSelection,
      });
      const _result:
        | (typeof _response)['action']
        | typeof DATE_SET_ACTION
        | typeof TIME_SET_ACTION
        | typeof NEUTRAL_BUTTON_ACTION
        | typeof DISMISS_ACTION extends (typeof _response)['action']
        ? typeof _response
        : Omit<typeof _response, 'action'> & {
            action:
              | (typeof _response)['action']
              | typeof DATE_SET_ACTION
              | typeof TIME_SET_ACTION
              | typeof NEUTRAL_BUTTON_ACTION
              | typeof DISMISS_ACTION;
          } = _response;
      handlePickerResponse(_result, props);
    } catch (error) {
      onError?.(error);
    }
  };
  presentPicker();
}
function dismiss(
  mode: AndroidNativeProps['mode'],
  design: AndroidNativeProps['design'] = 'default',
): Promise<boolean> {
  const pickers = design === 'material' ? materialPickers : defaultPickers;
  return pickers[mode].dismiss();
}
export const DateTimePickerAndroid = {
  open,
  dismiss,
};
