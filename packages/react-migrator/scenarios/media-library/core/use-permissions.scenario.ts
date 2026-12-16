// `usePermissions` of the current surface as upstream has it
import { describe, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { permissionHookCases } from '../../shared/permission-hook-cases.fixture';
import { usePermissions } from './index';

const native = vi.hoisted(() => ({
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
}));

// The current surface extends the native classes while it loads
vi.mock('./native-module', () => ({
  expoMediaLibraryNext: {
    ...native,
    Query: class {},
    Asset: class {},
    Album: class {},
  },
}));

const mount = hookScreen(mountTarget);

describe('permissions', () => {
  permissionHookCases({ usePermissions, native, mount });
});
