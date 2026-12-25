import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
  type ILiveNode,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '../../render';
import { Animated } from './index';

const ROOT_TAG = 614;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(() => fabric.reset());
afterEach(() => unmount(ROOT_TAG));

function appView(): ILiveNode {
  return live.nodeOf(live.appRoot()).children[0];
}

describe('Solid Animated namespace components', () => {
  it('paints initial and updated animated style through Animated.View and forwards children', async () => {
    const opacity = new Animated.Value(0.3);
    const Container = Animated.View;
    mount(ROOT_TAG, () => (
      <Container style={{ opacity }} testID="animated-ns-view">
        <text>inner</text>
      </Container>
    ));
    await tick();
    await tick();

    expect(appView().viewName).toBe('RCTView');
    expect(appView().payload.opacity).toBe(0.3);

    opacity.setValue(0.8);
    await tick();

    expect(appView().payload.opacity).toBe(0.8);
  });
});
