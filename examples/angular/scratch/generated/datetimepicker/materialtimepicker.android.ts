import { TIME_SET_ACTION, DISMISS_ACTION, ANDROID_DISPLAY } from './constants';
import { toMilliseconds } from './utils';
import RNMaterialTimePickerAndroid from './specs/NativeModuleMaterialTimePicker';
import type { TimePickerOptions, DateTimePickerResult } from './types';
export default class MaterialTimePickerAndroid {
  static async open<_Options extends DateInput<TimePickerOptions, 'value'>>(
    options: _Options,
  ): Promise<DateTimePickerResult> {
    toMilliseconds(options, 'value');
    options.display = options.display || ANDROID_DISPLAY.default;
    return RNMaterialTimePickerAndroid.open(options);
  }
  static async dismiss(): Promise<boolean> {
    return RNMaterialTimePickerAndroid.dismiss();
  }
  static readonly timeSetAction: 'timeSetAction' = TIME_SET_ACTION;
  static readonly dismissedAction: 'dismissedAction' = DISMISS_ACTION;
}
type DateInput<T, Keys> = {
  [P in keyof T]: P extends Keys
    ? Date extends T[P]
      ? T[P] | number
      : T[P]
    : T[P];
};
