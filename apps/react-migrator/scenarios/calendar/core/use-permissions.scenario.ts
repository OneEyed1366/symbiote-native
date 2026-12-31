// The calendar and reminders permission hooks of the current surface as upstream has them
import { describe, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { permissionHookCases } from '../../shared/permission-hook-cases.fixture';
import { useCalendarPermissions, useRemindersPermissions } from './index';

const native = vi.hoisted(() => ({
  getCalendarPermissions: vi.fn(),
  requestCalendarPermissions: vi.fn(),
  getRemindersPermissions: vi.fn(),
  requestRemindersPermissions: vi.fn(),
}));

// The current surface extends the native classes while it loads
vi.mock('./native-module', () => ({
  expoCalendarNext: {
    ...native,
    ExpoCalendar: class {},
    ExpoCalendarEvent: class {},
    ExpoCalendarAttendee: class {},
    ExpoCalendarReminder: class {},
  },
}));

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const mount = hookScreen(mountTarget);

describe.each([
  {
    scope: 'calendar',
    usePermissions: useCalendarPermissions,
    get: native.getCalendarPermissions,
    request: native.requestCalendarPermissions,
  },
  {
    scope: 'reminders',
    usePermissions: useRemindersPermissions,
    get: native.getRemindersPermissions,
    request: native.requestRemindersPermissions,
  },
])('$scope permissions', ({ usePermissions, get, request }) => {
  permissionHookCases({
    usePermissions,
    native: { getPermissionsAsync: get, requestPermissionsAsync: request },
    mount,
  });
});
