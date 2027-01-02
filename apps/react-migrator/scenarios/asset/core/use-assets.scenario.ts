import { vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { Asset, describeAssets } from '../use-assets.fixture';
import { useAssets } from './index';

vi.mock('./core', () => ({ Asset }));

describeAssets(hookScreen(mountTarget), useAssets);
