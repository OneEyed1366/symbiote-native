import { DATE_SET_ACTION, DISMISS_ACTION, ANDROID_DISPLAY } from './constants';
import { toMilliseconds } from './utils';
import RNDatePickerAndroid from './specs/NativeModuleDatePicker';
import type { DatePickerOptions, DateTimePickerResult } from './types';
export default class DatePickerAndroid {
  static async open<
    _Options extends DateInput<
      DatePickerOptions,
      'value' | 'minimumDate' | 'maximumDate'
    >,
  >(options: _Options): Promise<DateTimePickerResult> {
    toMilliseconds(options, 'value', 'minimumDate', 'maximumDate');
    options.display = options.display || ANDROID_DISPLAY.default;
    return RNDatePickerAndroid.open(options);
  }
  static async dismiss(): Promise<boolean> {
    return RNDatePickerAndroid.dismiss();
  }
  static readonly dateSetAction: 'dateSetAction' = DATE_SET_ACTION;
  static readonly dismissedAction: 'dismissedAction' = DISMISS_ACTION;
}
type DateInput<T, Keys> = {
  [P in keyof T]: P extends Keys
    ? Date extends T[P]
      ? T[P] | number
      : T[P]
    : T[P];
};
