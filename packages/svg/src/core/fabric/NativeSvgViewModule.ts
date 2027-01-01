import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/engine';

export type ISpec = TurboModule & {
  toDataURL(
    tag: CodegenTypes.Double | null,
    options?: object,
    callback?: (base64: string) => void,
  ): void;
};

export default TurboModuleRegistry.getEnforcing<ISpec>('RNSVGSvgViewModule');
