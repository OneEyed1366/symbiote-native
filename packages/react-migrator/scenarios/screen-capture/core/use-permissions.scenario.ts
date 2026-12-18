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

vi.mock('./native-module', () => ({ expoScreenCapture: native }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

permissionHookCases({ usePermissions, native, mount: hookScreen(mountTarget) });
