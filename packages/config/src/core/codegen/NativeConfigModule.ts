import type { TurboModule } from 'react-native';
import { getNativeModule } from '@symbiote-native/engine';

export type INativeConfig = Record<string, string | undefined>;

export type IConfigModuleSpec = TurboModule & {
  readonly getConfig: () => {
    config: INativeConfig;
  };
};

export default getNativeModule<IConfigModuleSpec>('RNCConfigModule');
