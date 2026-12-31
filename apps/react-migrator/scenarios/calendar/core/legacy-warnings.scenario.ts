// The legacy methods upstream keeps on its current surface only to say they moved
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as library from './index';

// The current surface extends the native classes while it loads
vi.mock('./native-module', () => ({
  expoCalendarNext: {
    ExpoCalendar: class {},
    ExpoCalendarEvent: class {},
    ExpoCalendarAttendee: class {},
    ExpoCalendarReminder: class {},
  },
}));

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const calls: [string, () => unknown][] = [
  ['createEventInCalendarAsync', () => library.createEventInCalendarAsync()],
  [
    'openEventInCalendarAsync',
    () => library.openEventInCalendarAsync({ id: 'a' }),
  ],
  [
    'editEventInCalendarAsync',
    () => library.editEventInCalendarAsync({ id: 'a' }),
  ],
  ['isAvailableAsync', () => library.isAvailableAsync()],
  ['getCalendarsAsync', () => library.getCalendarsAsync()],
  ['createCalendarAsync', () => library.createCalendarAsync()],
  ['updateCalendarAsync', () => library.updateCalendarAsync('a', {})],
  ['deleteCalendarAsync', () => library.deleteCalendarAsync('a')],
  [
    'getEventsAsync',
    () => library.getEventsAsync(['a'], new Date(), new Date()),
  ],
  ['getEventAsync', () => library.getEventAsync('a')],
  ['createEventAsync', () => library.createEventAsync('a')],
  ['updateEventAsync', () => library.updateEventAsync('a')],
  ['deleteEventAsync', () => library.deleteEventAsync('a')],
  ['getAttendeesForEventAsync', () => library.getAttendeesForEventAsync('a')],
  ['createAttendeeAsync', () => library.createAttendeeAsync('a', {})],
  ['updateAttendeeAsync', () => library.updateAttendeeAsync('a')],
  ['deleteAttendeeAsync', () => library.deleteAttendeeAsync('a')],
  ['getDefaultCalendarAsync', () => library.getDefaultCalendarAsync()],
  [
    'getRemindersAsync',
    () => library.getRemindersAsync(['a'], null, null, null),
  ],
  ['getReminderAsync', () => library.getReminderAsync('a')],
  ['createReminderAsync', () => library.createReminderAsync('a')],
  ['updateReminderAsync', () => library.updateReminderAsync('a')],
  ['deleteReminderAsync', () => library.deleteReminderAsync('a')],
  ['getSourcesAsync', () => library.getSourcesAsync()],
  ['getSourceAsync', () => library.getSourceAsync('a')],
  ['openEventInCalendar', () => library.openEventInCalendar('a')],
  ['requestPermissionsAsync', () => library.requestPermissionsAsync()],
  ['getCalendarPermissionsAsync', () => library.getCalendarPermissionsAsync()],
  [
    'getRemindersPermissionsAsync',
    () => library.getRemindersPermissionsAsync(),
  ],
  [
    'requestCalendarPermissionsAsync',
    () => library.requestCalendarPermissionsAsync(),
  ],
  [
    'requestRemindersPermissionsAsync',
    () => library.requestRemindersPermissionsAsync(),
  ],
];

describe('a method kept from the legacy surface', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  beforeEach(() => {
    warn.mockClear();
  });

  it.each(calls)('%s fails and names the legacy import', async (name, call) => {
    const attempt = async (): Promise<unknown> => call();

    await expect(attempt()).rejects.toThrow(
      `Method ${name} imported from "expo-calendar"`,
    );
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
