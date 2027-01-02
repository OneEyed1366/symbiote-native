import { describe, expect, it } from 'vitest';
import { fullUUID } from './Utils';

describe('@symbiote-native/ble-plx', () => {
  it('expands 16-bit and 32-bit UUIDs to lowercase 128-bit format', () => {
    expect(fullUUID('180D')).toBe('0000180d-0000-1000-8000-00805f9b34fb');
    expect(fullUUID('0000180D')).toBe('0000180d-0000-1000-8000-00805f9b34fb');
    expect(fullUUID('0000180D-0000-1000-8000-00805F9B34FB')).toBe(
      '0000180d-0000-1000-8000-00805f9b34fb',
    );
  });
});
