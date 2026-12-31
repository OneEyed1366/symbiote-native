// `usePowerState` mounted in React: the run that holds upstream itself to the shared cases
import { afterEach, beforeEach, vi } from 'vitest';
import { unmount } from '@symbiote-native/react';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { core, describePowerState } from '../power-state.fixture';
import { mountReactHook } from '../../shared/mount-react.fixture';
import { usePowerState } from './index';

vi.mock('../core', () => core);

const ROOT_TAG = 961;
const fabric = installRecordingFabric();

beforeEach(() => fabric.reset());

afterEach(() => unmount(ROOT_TAG));

describePowerState(() => mountReactHook(ROOT_TAG, usePowerState));
