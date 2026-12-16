import { DATE_SET_ACTION, DISMISS_ACTION } from './constants';
import { toMilliseconds } from './utils';
import RNMaterialDatePickerAndroid from './specs/NativeModuleMaterialDatePicker';
import type { DatePickerOptions, DateTimePickerResult } from './types';
export default class MaterialDatePickerAndroid {
  static async open<
    _Options extends DateInput<
      DatePickerOptions,
      'value' | 'minimumDate' | 'maximumDate'
    >,
  >(options: _Options): Promise<DateTimePickerResult> {
    toMilliseconds(options, 'value', 'minimumDate', 'maximumDate');
    return RNMaterialDatePickerAndroid.open(options);
  }
  static async dismiss(): Promise<boolean> {
    return RNMaterialDatePickerAndroid.dismiss();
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
