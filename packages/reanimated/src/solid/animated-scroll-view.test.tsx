import { createLiveTree } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/solid';
import type { IViewProps } from '@symbiote-native/solid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from 'react-native-reanimated/src/common';
import { WorkletEventHandler } from 'react-native-reanimated/src/WorkletEventHandler';
import { updateProps } from 'react-native-reanimated/src/updateProps';
import { installWrapperHost } from '../../test-support/wrapper-host';
import { renderComposable } from '../../test-support/render-solid-composable';
import { settle, workletOf } from '../../test-support/worklet';
import { createAnimatedRef } from '../core/animated-ref';
import { createSharedValue } from '../core/shared-value';
import { AnimatedScrollView } from './animated-scroll-view';
import Animated, { createAnimatedComponent } from './animated';
import { hooks } from './primitives/hooks';
import '../register';

vi.mock('react-native-reanimated/src/updateProps', () => ({
  updateProps: vi.fn(),
}));

type IHandler = WorkletEventHandler<object>;
type IProps = Parameters<typeof AnimatedScrollView>[0];

const { useAnimatedScrollHandler } = hooks;
const host = installWrapperHost();
const live = createLiveTree(host.fabric);
const ROOT_TAG = 16_851;
const registered: IHandler[] = [];

vi.spyOn(WorkletEventHandler.prototype, 'registerForEvents').mockImplementation(
  function (this: IHandler) {
    registered.push(this);
    return 0;
  },
);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  unmount(ROOT_TAG);
  registered.splice(0);
  vi.useRealTimers();
});

function scroll(x: number, y: number) {
  return { eventName: 'onScroll', contentOffset: { x, y } };
}

async function mountScrollView(props: IProps) {
  mount(ROOT_TAG, () => <AnimatedScrollView {...props} />);
  await settle();
}

async function payloadOf(props: IProps): Promise<Record<string, unknown>> {
  const ref = createAnimatedRef();
  await mountScrollView({ ...props, ref });
  if (ref.current === null) throw new Error('the scroll view did not mount');
  return live.nodeOf(ref.current).payload;
}

describe('Animated.ScrollView', () => {
  it('passes animated props through a platform-selectable forwarding component', async () => {
    const Clipping = (props: IViewProps) => <view {...props} />;
    const Wrapped = Animated.createAnimatedComponent(Clipping);
    expect(Wrapped).toBe(Clipping);
    expect(createAnimatedComponent).toBe(Animated.createAnimatedComponent);
    const ref = createAnimatedRef();
    function Screen() {
      const Selected = ref.current === null ? Wrapped : Clipping;
      const animatedProps = hooks.useAnimatedProps(
        workletOf(() => ({ nativeID: 'animated' }), [], 81),
      );
      return <Selected ref={ref} animatedProps={animatedProps} />;
    }
    mount(ROOT_TAG, () => <Screen />);
    await settle();
    expect(ref.current).not.toBeNull();
    if (ref.current === null) throw new Error('no wrapped host');
    expect(live.nodeOf(ref.current).payload.nativeID).toBe('animated');
    expect(updateProps).toHaveBeenCalled();
  });

  it('asks for a scroll event every frame, as the author expects of an animation', async () => {
    const payload = await payloadOf({});

    expect(payload.scrollEventThrottle).toBe(1);
  });

  it('leaves the scroll event throttle the author chose alone', async () => {
    const payload = await payloadOf({ scrollEventThrottle: 16 });

    expect(payload.scrollEventThrottle).toBe(16);
  });

  it('hands the node to the animated ref the author gave', async () => {
    const ref = createAnimatedRef();

    await mountScrollView({ ref });

    const node = ref.current;
    if (node === null) throw new Error('the scroll view did not mount');
    expect(ref()).toBe(host.wrapperOf(node));
  });
});

describe('Animated.ScrollView with a scrollViewOffset', () => {
  it('writes its scroll position into the shared value it was given', async () => {
    const { shared } = createSharedValue(0);
    await mountScrollView({ scrollViewOffset: shared });

    registered[0]?.worklet(scroll(0, 40));

    expect(shared.value).toBe(40);
  });

  it('registers for no scroll event when it was given no offset', async () => {
    await mountScrollView({});

    expect(registered).toHaveLength(0);
  });
});

describe('useScrollOffset on the ref of an Animated.ScrollView', () => {
  it('listens to the view, and reports no ref that is still to get one', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    // The offset is asked for in the parent, before the scroll view that takes the ref exists
    function OffsetHost() {
      const scroller = hooks.useAnimatedRef();
      hooks.useScrollOffset(scroller);
      return <AnimatedScrollView ref={scroller} />;
    }

    mount(ROOT_TAG, () => <OffsetHost />);
    await settle();

    expect(registered).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('Animated.ScrollView with a worklet scroll handler', () => {
  it('registers the handler for the events of its node', async () => {
    const handler = renderComposable(() =>
      useAnimatedScrollHandler(workletOf(vi.fn(), [], 71)),
    );
    const onScroll = handler.result();

    await mountScrollView({ onScroll });

    expect(registered).toContain(onScroll.workletEventHandler);
    handler.unmount();
  });
});
