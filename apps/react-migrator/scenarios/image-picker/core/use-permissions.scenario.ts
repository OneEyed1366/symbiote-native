// The camera and media library permission hooks as upstream has them
import { describe, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { permissionHookCases } from '../../shared/permission-hook-cases.fixture';
import { useCameraPermissions, useMediaLibraryPermissions } from './index';

const native = vi.hoisted(() => ({
  getCameraPermissionsAsync: vi.fn(),
  requestCameraPermissionsAsync: vi.fn(),
  getMediaLibraryPermissionsAsync: vi.fn(),
  requestMediaLibraryPermissionsAsync: vi.fn(),
}));

vi.mock('./native-module', () => ({ expoImagePicker: native }));

const mount = hookScreen(mountTarget);

describe.each([
  {
    scope: 'camera',
    usePermissions: useCameraPermissions,
    get: native.getCameraPermissionsAsync,
    request: native.requestCameraPermissionsAsync,
  },
  {
    scope: 'media library',
    usePermissions: useMediaLibraryPermissions,
    get: native.getMediaLibraryPermissionsAsync,
    request: native.requestMediaLibraryPermissionsAsync,
  },
])('$scope permissions', ({ usePermissions, get, request }) => {
  permissionHookCases({
    usePermissions,
    native: { getPermissionsAsync: get, requestPermissionsAsync: request },
    mount,
  });
});
