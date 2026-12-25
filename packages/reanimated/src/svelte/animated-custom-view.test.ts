import { createLiveTree } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import { updateProps } from 'react-native-reanimated/src/updateProps';
import {
  recordUpdateWrites,
  type IUpdateWrite,
} from '../../test-support/update-writes';
import { settle } from '../../test-support/worklet';
import { createSharedValue } from '../core/shared-value';
import { installWrapperHost } from '../../test-support/wrapper-host';
import { mountSvelte } from '../../test-support/mount-svelte';
import { workletOf } from '../../test-support/worklet';
import { createAnimatedPropsController } from '../core/animated-style';
import { createAnimatedComponent } from './animated';
import CustomView from './animated-custom-view.fixture.svelte';
import '../register';

vi.mock('react-native-reanimated/src/updateProps', () => ({
  updateProps: vi.fn(),
}));

const host = installWrapperHost();
const live = createLiveTree(host.fabric);

it('forwards animated props through an animated custom component to its host', async () => {
  vi.useFakeTimers();
  const writes: IUpdateWrite[] = [];
  recordUpdateWrites(updateProps, writes);
  const { shared } = createSharedValue('animated label');
  const updater = workletOf(
    () => ({ accessibilityLabel: shared.value }),
    [shared],
  );
  const controller = createAnimatedPropsController(updater);
  controller.start(updater);
  const unmount = await mountSvelte(
    16_807,
    createAnimatedComponent(CustomView),
    {
      animatedProps: controller.handle,
    },
  );
  try {
    const view = host.fabric.find(
      node => node.props.testID === 'animated-custom-view',
    );
    if (!view) throw new Error('the custom view did not mount');
    expect(live.nodeOf(view.handle).payload.accessibilityLabel).toBe(
      'animated label',
    );
    shared.value = 'updated label';
    await settle();
    expect(
      writes.some(
        write =>
          JSON.stringify(write.updates).includes('updated label') &&
          write.views.some(
            descriptor =>
              typeof descriptor === 'object' &&
              descriptor !== null &&
              Reflect.get(descriptor, 'shadowNodeWrapper') ===
                host.wrapperOf(view.handle),
          ),
      ),
    ).toBe(true);
  } finally {
    unmount();
    controller.dispose();
    vi.useRealTimers();
  }
});
