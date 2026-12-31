import { vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { describeNetworkState, native } from '../network-state.fixture';
import { useNetworkState } from './index';

vi.mock('./native-module', () => ({ expoNetwork: native }));

describeNetworkState(hookScreen(mountTarget), useNetworkState);
