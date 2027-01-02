import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/engine';

export type IRNRestartSpec = TurboModule & {
  /**
   * @deprecated use `restart` instead
   */
  Restart(reason: string | null): void;
  restart(reason: string | null): void;
  getReason(): Promise<string | null>;
};

export default TurboModuleRegistry.get<IRNRestartSpec>('RNRestart');
