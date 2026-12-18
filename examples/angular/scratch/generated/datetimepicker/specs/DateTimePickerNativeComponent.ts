import { type IViewBase as ViewProps } from '../view-props';
import type { IElementProps as NativeViewBase } from '@symbiote-native/angular';
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import type { HostComponent } from 'react-native';
import type {
  BubblingEventHandler,
  Double,
  Int32,
  WithDefault,
} from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
type DateTimePickerEvent = Readonly<{
  timestamp: Double;
  utcOffset: Int32;
}>;
interface NativeProps extends ViewProps<
  NativeViewBase,
  | 'accentColor'
  | 'date'
  | 'displayIOS'
  | 'locale'
  | 'maximumDate'
  | 'minimumDate'
  | 'minuteInterval'
  | 'mode'
  | 'onChange'
  | 'onPickerDismiss'
  | 'textColor'
  | 'themeVariant'
  | 'timeZoneName'
  | 'timeZoneOffsetInMinutes'
  | 'enabled'
> {
  readonly accentColor?: ColorValue | null | undefined;
  readonly date?: Double | null | undefined;
  readonly displayIOS?: WithDefault<
    'default' | 'spinner' | 'compact' | 'inline',
    'default'
  >;
  readonly locale?: string | null | undefined;
  readonly maximumDate?: Double | null | undefined;
  readonly minimumDate?: Double | null | undefined;
  readonly minuteInterval?: Int32 | null | undefined;
  readonly mode?: WithDefault<
    'date' | 'time' | 'datetime' | 'countdown',
    'date'
  >;
  readonly onChange?:
    BubblingEventHandler<DateTimePickerEvent> | null | undefined;
  readonly onPickerDismiss?: BubblingEventHandler<null> | null | undefined;
  readonly textColor?: ColorValue | null | undefined;
  readonly themeVariant?: WithDefault<
    'dark' | 'light' | 'unspecified',
    'unspecified'
  >;
  readonly timeZoneName?: string | null | undefined;
  readonly timeZoneOffsetInMinutes?: Double | null | undefined;
  readonly enabled?: WithDefault<boolean, true>;
}
export default codegenNativeComponent<NativeProps>('RNDateTimePicker', {
  excludedPlatforms: ['android'],
  interfaceOnly: true,
}) as HostComponent<NativeProps>;
