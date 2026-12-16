import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/angular';
export interface Spec extends TurboModule {
  toDataURL(
    tag: CodegenTypes.Double | null,
    options?: Object,
    callback?: (base64: string) => void,
  ): void;
}
export default TurboModuleRegistry.getEnforcing<Spec>('RNSVGSvgViewModule');
