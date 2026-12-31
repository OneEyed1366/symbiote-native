// The screen a scenario file's component cases run on
import { afterEach, beforeEach } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import type {
  IMountComponent,
  IMountedComponent,
} from './mounted-component.fixture';

// A fresh recording fabric for each case, and every component a case mounted is taken down after it
export function componentScreen(
  mountComponent: IMountComponent,
): IMountComponent {
  const fabric = installRecordingFabric();
  const mounted: IMountedComponent[] = [];
  beforeEach(() => fabric.reset());
  afterEach(() => {
    for (const each of mounted.splice(0)) each.unmount();
  });
  return (component, props) => {
    const one = mountComponent(component, props);
    mounted.push(one);
    return one;
  };
}
