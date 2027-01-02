// The three permission hooks as upstream has them, one per scope
import { describe, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { permissionHookCases } from '../../shared/permission-hook-cases.fixture';
import {
  useBackgroundPermissions,
  useForegroundPermissions,
  useMotionActivityPermissions,
} from './index';

const native = vi.hoisted(() => ({
  getForegroundPermissionsAsync: vi.fn(),
  requestForegroundPermissionsAsync: vi.fn(),
  getBackgroundPermissionsAsync: vi.fn(),
  requestBackgroundPermissionsAsync: vi.fn(),
  getMotionActivityPermissionsAsync: vi.fn(),
  requestMotionActivityPermissionsAsync: vi.fn(),
}));

vi.mock('./native-module', () => ({ expoLocation: native }));

const mount = hookScreen(mountTarget);

describe.each([
  {
    scope: 'foreground',
    usePermissions: useForegroundPermissions,
    get: native.getForegroundPermissionsAsync,
    request: native.requestForegroundPermissionsAsync,
  },
  {
    scope: 'background',
    usePermissions: useBackgroundPermissions,
    get: native.getBackgroundPermissionsAsync,
    request: native.requestBackgroundPermissionsAsync,
  },
  {
    scope: 'motion activity',
    usePermissions: useMotionActivityPermissions,
    get: native.getMotionActivityPermissionsAsync,
    request: native.requestMotionActivityPermissionsAsync,
  },
])('$scope permissions', ({ usePermissions, get, request }) => {
  permissionHookCases({
    usePermissions,
    native: { getPermissionsAsync: get, requestPermissionsAsync: request },
    mount,
  });
});
