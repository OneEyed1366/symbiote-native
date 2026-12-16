// `usePermissions` as upstream has it: ours replaces it with hooks that also hand an `error`
import { vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { permissionHookCases } from '../../shared/permission-hook-cases.fixture';
import { usePermissions } from './index';

const native = vi.hoisted(() => ({
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
}));

// Only Android asks the native module, iOS answers granted on its own
vi.mock('./native-module', () => ({ expoCellular: native }));
vi.mock('expo-modules-core', () => ({
  Platform: { OS: 'android' },
  PermissionStatus: { GRANTED: 'granted' },
}));

permissionHookCases({ usePermissions, native, mount: hookScreen(mountTarget) });
