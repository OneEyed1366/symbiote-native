import { type TurboModule } from 'react-native';
import { TurboModuleRegistry } from '@symbiote-native/angular';
import type { Double } from 'react-native/Libraries/Types/CodegenTypes';
export interface Spec extends TurboModule {
  getConstants: () => {
    initialWindowMetrics?: {
      insets: {
        top: Double;
        right: Double;
        bottom: Double;
        left: Double;
      };
      verticalCornerAdaptedInsets: {
        top: Double;
        right: Double;
        bottom: Double;
        left: Double;
      };
      horizontalCornerAdaptedInsets: {
        top: Double;
        right: Double;
        bottom: Double;
        left: Double;
      };
      frame: {
        x: Double;
        y: Double;
        width: Double;
        height: Double;
      };
    };
  };
}
export default TurboModuleRegistry.get<Spec>('RNCSafeAreaContext');
