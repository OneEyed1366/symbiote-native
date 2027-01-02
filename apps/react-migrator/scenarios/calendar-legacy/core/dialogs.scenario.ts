// The system calendar dialogs of the legacy surface, which the hand tests leave out
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEventInCalendarAsync,
  editEventInCalendarAsync,
  openEventInCalendarAsync,
} from './index';

const native = vi.hoisted(() => ({
  createEventInCalendarAsync: vi.fn(),
  openEventInCalendarAsync: vi.fn(),
  editEventInCalendarAsync: vi.fn(),
}));

vi.mock('./native-module', () => ({ expoCalendar: native }));

const DIALOG_RESULT = { action: 'saved', id: 'event-1' };

describe('the system calendar dialogs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    native.createEventInCalendarAsync.mockResolvedValue(DIALOG_RESULT);
    native.openEventInCalendarAsync.mockResolvedValue(DIALOG_RESULT);
    native.editEventInCalendarAsync.mockResolvedValue(DIALOG_RESULT);
  });

  it('create an event with the details and the presentation options together', async () => {
    const result = await createEventInCalendarAsync(
      { title: 'Lunch' },
      { startNewActivityTask: false },
    );

    expect(result).toBe(DIALOG_RESULT);
    expect(native.createEventInCalendarAsync).toHaveBeenCalledWith({
      title: 'Lunch',
      startNewActivityTask: false,
    });
  });

  it('open an event by its id, with the presentation options', async () => {
    await openEventInCalendarAsync({ id: 'event-1' }, { allowsEditing: true });

    expect(native.openEventInCalendarAsync).toHaveBeenCalledWith({
      id: 'event-1',
      allowsEditing: true,
    });
  });

  it('edit an event by its id', async () => {
    await editEventInCalendarAsync({ id: 'event-1' });

    expect(native.editEventInCalendarAsync).toHaveBeenCalledWith({
      id: 'event-1',
    });
  });

  it.each([
    ['open', () => openEventInCalendarAsync({ id: '' })],
    ['edit', () => editEventInCalendarAsync({ id: '' })],
  ])('refuse to %s an event without an id', async (_, call) => {
    await expect(call()).rejects.toThrow('must be called with an id');
  });
});
