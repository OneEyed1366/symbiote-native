import type { TurboModule } from 'react-native/Libraries/TurboModule/RCTExport';
import { TurboModuleRegistry } from '@symbiote-native/angular';
export type TimePickerOpenParams = Readonly<{
  dialogButtons?: Readonly<{
    string: string;
  }>;
  initialInputMode?: string;
  title?: string;
  is24Hour?: boolean;
  timeZoneOffsetInMinutes?: number;
}>;
type TimeSetAction = 'timeSetAction' | 'dismissedAction';
type TimePickerResult = Readonly<{
  action: TimeSetAction;
  timestamp: number;
  utcOffset: number;
}>;
export interface Spec extends TurboModule {
  readonly dismiss: () => Promise<boolean>;
  readonly open: (params: {
    [P in keyof TimePickerOpenParams]: P extends 'is24Hour'
      ? TimePickerOpenParams[P] | null
      : TimePickerOpenParams[P];
  }) => Promise<TimePickerResult>;
}
export default TurboModuleRegistry.getEnforcing<Spec>(
  'RNCMaterialTimePicker',
) as Spec;
