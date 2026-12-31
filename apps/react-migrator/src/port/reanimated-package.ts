import { PORT_TARGET, type IPortTarget } from './targets.ts';

export const REANIMATED_MODULE = 'react-native-reanimated';
export const REANIMATED_PACKAGE: ReadonlyMap<IPortTarget, string> = new Map([
  [PORT_TARGET.vueSfc, '@symbiote-native/reanimated/vue'],
  [PORT_TARGET.vueTsx, '@symbiote-native/reanimated/vue'],
  [PORT_TARGET.solid, '@symbiote-native/reanimated/solid'],
  [PORT_TARGET.svelte, '@symbiote-native/reanimated/svelte'],
  [PORT_TARGET.angular, '@symbiote-native/reanimated/angular'],
]);
