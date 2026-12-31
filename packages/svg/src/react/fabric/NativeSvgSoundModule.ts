import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/react';
export interface Spec extends TurboModule {
  playTouchSound(): void;
}
export default TurboModuleRegistry.getEnforcing<Spec>('RNSVGSoundModule');
