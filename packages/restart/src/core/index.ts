import { getNativeModule } from '@symbiote-native/engine';
import type { IRNRestartSpec } from './NativeRNRestart';

const LINKING_ERROR =
  "The package 'react-native-restart' doesn't seem to be linked. Make sure:\n\n" +
  '- You rebuilt the app after installing the package\n' +
  '- You are not using Expo Go (this library requires a development build)';

function requireModule(): IRNRestartSpec {
  const nativeModule = getNativeModule<IRNRestartSpec>('RNRestart');
  if (nativeModule == null) {
    throw new Error(LINKING_ERROR);
  }
  return nativeModule;
}

export type IRestart = {
  /**
   * @deprecated use `restart` instead
   */
  Restart(reason?: string): void;
  restart(reason?: string): void;
  getReason(): Promise<string | null>;
};

export const RNRestart: IRestart = {
  restart(reason?: string): void {
    requireModule().restart(reason ?? null);
  },
  Restart(reason?: string): void {
    requireModule().Restart(reason ?? null);
  },
  getReason(): Promise<string | null> {
    return requireModule().getReason();
  },
};

export default RNRestart;
export type { IRNRestartSpec } from './NativeRNRestart';
