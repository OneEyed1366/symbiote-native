import type { TurboModule } from 'react-native/Libraries/TurboModule/RCTExport';
import { TurboModuleRegistry } from '@symbiote-native/angular';
export type DatePickerOpenParams = Readonly<{
  dialogButtons?: Readonly<{
    string: string;
  }>;
  initialInputMode?: string;
  title?: string;
  maximumDate?: number;
  minimumDate?: number;
  fullscreen?: boolean;
  testID?: string;
  timeZoneName?: number;
  timeZoneOffsetInMinutes?: number;
  firstDayOfWeek?: number;
  startOnYearSelection?: boolean;
}>;
type DateSetAction = 'dateSetAction' | 'dismissedAction';
type DatePickerResult = Readonly<{
  action: DateSetAction;
  timestamp: number;
  utcOffset: number;
}>;
export interface Spec extends TurboModule {
  readonly dismiss: () => Promise<boolean>;
  readonly open: (params: {
    [P in keyof DatePickerOpenParams]: P extends 'maximumDate' | 'minimumDate'
      ? DatePickerOpenParams[P] | null
      : DatePickerOpenParams[P];
  }) => Promise<DatePickerResult>;
}
export default TurboModuleRegistry.getEnforcing<Spec>(
  'RNCMaterialDatePicker',
) as Spec;
