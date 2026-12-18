import type { INativeSyntheticEvent as SyntheticEvent } from '@symbiote-native/angular';
import type { HostComponent } from 'react-native';
import type { IElementProps as _ViewProps } from '@symbiote-native/angular';
type ViewProps = Omit<
  _ViewProps,
  | 'onPress'
  | 'onPressIn'
  | 'onPressOut'
  | 'onPressMove'
  | 'onLongPress'
  | 'style'
  | 'styleProp'
> & {
  style?: import('@symbiote-native/angular').IStyleProp<
    import('@symbiote-native/angular').IViewStyle
  >;
};
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import {
  type ANDROID_MODE,
  type ANDROID_DISPLAY,
  type DAY_OF_WEEK,
  type IOS_DISPLAY,
  type IOS_MODE,
  type WINDOWS_MODE,
  type ANDROID_EVT_TYPE,
} from './constants';
export type IOSDisplay = keyof typeof IOS_DISPLAY;
export type IOSMode = keyof typeof IOS_MODE;
type AndroidMode = keyof typeof ANDROID_MODE;
type WindowsMode = keyof typeof WINDOWS_MODE;
type Display = keyof typeof ANDROID_DISPLAY;
type AndroidEvtTypes = keyof typeof ANDROID_EVT_TYPE;
type MinuteInterval =
  1 | 2 | 3 | 4 | 5 | 6 | 10 | 12 | 15 | 20 | 30 | null | undefined;
export type NativeEventIOS = SyntheticEvent<
  Readonly<{
    timestamp: number;
    utcOffset: number;
  }>
>;
export type DateTimePickerEvent = {
  type: AndroidEvtTypes;
  nativeEvent: Readonly<{
    timestamp: number;
    utcOffset: number;
  }>;
};
export type DateTimePickerChangeEvent = {
  nativeEvent: Readonly<{
    timestamp: number;
    utcOffset: number;
  }>;
};
type BaseOptions = {
  value: Date;
  onChange?:
    ((event: DateTimePickerEvent, date?: Date) => void) | null | undefined;
  onValueChange?:
    ((event: DateTimePickerChangeEvent, date: Date) => void) | null | undefined;
  onDismiss?: (() => void) | null | undefined;
  onNeutralButtonPress?: (() => void) | null | undefined;
};
type DateOptions = BaseOptions & {
  maximumDate?: Date | null | undefined;
  minimumDate?: Date | null | undefined;
};
type TimeOptions = Readonly<
  BaseOptions & {
    is24Hour?: boolean | null | undefined;
  }
>;
type ViewPropsWithoutChildren = Omit<ViewProps, 'children'>;
export type BaseProps = Readonly<
  ViewPropsWithoutChildren &
    DateOptions & {
      timeZoneName?: string | null | undefined;
    }
>;
export type IOSNativeProps = Readonly<
  BaseProps & {
    locale?: string | null | undefined;
    minuteInterval?: MinuteInterval;
    mode?: IOSMode;
    timeZoneOffsetInMinutes?: number | null | undefined;
    textColor?: ColorValue | null | undefined;
    accentColor?: ColorValue | null | undefined;
    themeVariant?: 'dark' | 'light';
    display?: IOSDisplay;
    disabled?: boolean;
  }
>;
export type ButtonType = {
  label?: string;
  textColor?: ColorValue;
};
export type AndroidNativeProps = Readonly<
  BaseProps &
    DateOptions &
    TimeOptions & {
      mode: AndroidMode;
      display?: Display;
      timeZoneOffsetInMinutes?: number | null | undefined;
      title?: string;
      fullscreen?: boolean;
      initialInputMode?: 'default' | 'keyboard';
      design?: 'default' | 'material';
      startOnYearSelection?: boolean;
      minuteInterval?: MinuteInterval;
      positiveButton?: ButtonType;
      neutralButton?: ButtonType;
      negativeButton?: ButtonType;
      firstDayOfWeek?: typeof DAY_OF_WEEK;
      onError?: (arg0: unknown) => void;
    }
>;
export type DatePickerOptions = DateOptions & {
  display?: Display;
};
export type TimePickerOptions = TimeOptions & {
  minuteInterval?: MinuteInterval;
  display?: Display;
};
export type DateTimePickerResult = Readonly<{
  action: 'timeSetAction' | 'dateSetAction' | 'dismissedAction';
  timestamp: number;
  utcOffset: number;
}>;
export type RCTDateTimePickerNative = HostComponent<IOSNativeProps>;
export type NativeRef = {
  current: import('@symbiote-native/angular').IHostInstance | null;
};
export type WindowsDatePickerChangeEvent = {
  nativeEvent: {
    newDate: number;
  };
};
export type WindowsNativeProps = Readonly<
  BaseProps & {
    mode: WindowsMode;
    placeholderText?: string;
    dateFormat?:
      'day month year' | 'dayofweek day month' | 'longdate' | 'shortdate';
    dayOfWeekFormat?:
      | '{dayofweek.abbreviated(2)}'
      | '{dayofweek.abbreviated(3)}'
      | '{dayofweek.full}';
    firstDayOfWeek?: typeof DAY_OF_WEEK;
    timeZoneOffsetInSeconds?: number;
    is24Hour?: boolean;
    minuteInterval?: number;
    accessibilityLabel?: string;
  }
>;
