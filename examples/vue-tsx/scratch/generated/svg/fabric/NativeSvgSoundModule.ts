import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/vue';
export interface Spec extends TurboModule {
  playTouchSound(): void;
}
export default TurboModuleRegistry.getEnforcing<Spec>('RNSVGSoundModule');
