// A native module whose first readings the test releases itself, so an event can come first
import { vi } from 'vitest';
import { nativeEvent } from './power-state.fixture';

export const level = nativeEvent();
export const state = nativeEvent();
export const mode = nativeEvent();

// A reading equal to the start value shows only here that it was asked for and handed over
export const delivered = vi.fn();

let open: () => void = () => undefined;
let gate: Promise<void> = Promise.resolve();

export function holdSeeds(): void {
  delivered.mockClear();
  gate = new Promise(resolve => {
    open = resolve;
  });
}

export const releaseSeeds = (): void => open();

const held =
  <TValue>(value: TValue) =>
  async (): Promise<TValue> => {
    await gate;
    delivered();
    return value;
  };

export const core = {
  getBatteryLevelAsync: held(0.9),
  getBatteryStateAsync: held(2),
  isLowPowerModeEnabledAsync: held(false),
  addBatteryLevelListener: level.subscribe,
  addBatteryStateListener: state.subscribe,
  addLowPowerModeListener: mode.subscribe,
};
