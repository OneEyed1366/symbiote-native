// The Svelte copy of `usePowerState` under the shared cases
import { afterEach, beforeEach, vi } from 'vitest';
import { unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mountSvelteHook } from '../../shared/mount-svelte.fixture';
import { core, describePowerState } from '../power-state.fixture';
import { usePowerState } from './index';

vi.mock('../core', () => core);

const ROOT_TAG = 91_661;
const fabric = installRecordingFabric();

beforeEach(() => fabric.reset());

afterEach(() => unmount(ROOT_TAG));

describePowerState(() => mountSvelteHook(ROOT_TAG, usePowerState));
