import { describe, expect, it } from 'vitest';
import { createDateTimeSetEvtParams, createDismissEvtParams } from './eventCreators';
import { dateToMilliseconds, sharedPropsValidation } from './utils';

describe('date and time picker core', () => {
  it('converts dates and creates picker events', () => {
    const value = new Date('2024-01-02T03:04:00Z');
    expect(dateToMilliseconds(value)).toBe(value.getTime());
    expect(createDateTimeSetEvtParams(value, 60)).toEqual([
      { type: 'set', nativeEvent: { timestamp: value.getTime(), utcOffset: 60 } },
      value,
    ]);
    expect(createDismissEvtParams(value, 0)[0].type).toBe('dismissed');
  });

  it('rejects a minimum date after the maximum', () => {
    expect(() => sharedPropsValidation({
      value: new Date('2024-01-01'),
      minimumDate: new Date('2024-02-01'),
      maximumDate: new Date('2024-01-01'),
    })).toThrow();
  });
});
