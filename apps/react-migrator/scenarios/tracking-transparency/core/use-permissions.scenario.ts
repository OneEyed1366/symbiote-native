// `useTrackingPermissions` as upstream has it, without our `error` value
import { vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { permissionHookCases } from '../../shared/permission-hook-cases.fixture';
import { useTrackingPermissions } from './index';

const native = vi.hoisted(() => ({
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
}));

// Only iOS asks the native module, Android and web answer granted on their own
vi.mock('./native-module', () => ({ expoTrackingTransparency: native }));
vi.mock('expo-modules-core', () => ({
  Platform: { OS: 'ios' },
  PermissionStatus: { GRANTED: 'granted' },
}));

permissionHookCases({
  usePermissions: useTrackingPermissions,
  native,
  mount: hookScreen(mountTarget),
});
