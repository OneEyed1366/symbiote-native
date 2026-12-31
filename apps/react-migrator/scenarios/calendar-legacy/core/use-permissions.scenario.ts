// The calendar and reminders permission hooks of the legacy surface as upstream has them
import { describe, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { permissionHookCases } from '../../shared/permission-hook-cases.fixture';
import { useCalendarPermissions, useRemindersPermissions } from './index';

const native = vi.hoisted(() => ({
  getCalendarPermissionsAsync: vi.fn(),
  requestCalendarPermissionsAsync: vi.fn(),
  getRemindersPermissionsAsync: vi.fn(),
  requestRemindersPermissionsAsync: vi.fn(),
}));

vi.mock('./native-module', () => ({ expoCalendar: native }));

const mount = hookScreen(mountTarget);

describe.each([
  {
    scope: 'calendar',
    usePermissions: useCalendarPermissions,
    get: native.getCalendarPermissionsAsync,
    request: native.requestCalendarPermissionsAsync,
  },
  {
    scope: 'reminders',
    usePermissions: useRemindersPermissions,
    get: native.getRemindersPermissionsAsync,
    request: native.requestRemindersPermissionsAsync,
  },
])('$scope permissions', ({ usePermissions, get, request }) => {
  permissionHookCases({
    usePermissions,
    native: { getPermissionsAsync: get, requestPermissionsAsync: request },
    mount,
  });
});
