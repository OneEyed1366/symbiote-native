// The Angular copy of `usePowerState`, exported as `injectPowerState`, under the shared cases
import '@angular/compiler';
import { afterEach, vi } from 'vitest';
import { unmount } from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mountAngularHook } from '../../shared/mount-angular.fixture';
import { core, describePowerState } from '../power-state.fixture';
import { injectPowerState } from './index';

vi.mock('../core', () => core);

const ROOT_TAG = 981;
const fabric = installRecordingFabric();

afterEach(() => {
  unmount(ROOT_TAG);
  fabric.reset();
});

describePowerState(() => mountAngularHook(ROOT_TAG, injectPowerState));
