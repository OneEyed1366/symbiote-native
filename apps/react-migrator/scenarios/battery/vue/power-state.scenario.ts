// The Vue copy of `usePowerState` under the shared cases
import { afterEach, beforeEach, vi } from 'vitest';
import { unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mountVueHook } from '../../shared/mount-vue.fixture';
import { core, describePowerState } from '../power-state.fixture';
import { usePowerState } from './index';

vi.mock('../core', () => core);

const ROOT_TAG = 9_961;
const fabric = installRecordingFabric();

beforeEach(() => fabric.reset());

afterEach(() => unmount(ROOT_TAG));

describePowerState(() => mountVueHook(ROOT_TAG, usePowerState));
