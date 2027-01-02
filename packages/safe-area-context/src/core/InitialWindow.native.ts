import type { Metrics } from './types';
import NativeSafeAreaContext from './specs/NativeSafeAreaContext';
export const initialWindowMetrics = (NativeSafeAreaContext?.getConstants?.()
  ?.initialWindowMetrics ?? null) as Metrics | null;
export const initialWindowSafeAreaInsets = initialWindowMetrics?.insets;
