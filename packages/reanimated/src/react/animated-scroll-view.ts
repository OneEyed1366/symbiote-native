import {
  createElement,
  forwardRef,
  useCallback,
  type ComponentProps,
} from 'react';
import type { IHostInstance, IScrollViewProps } from '@symbiote-native/react';
import type { SharedValue } from 'react-native-reanimated/src/commonTypes';
import type { IAnimatedHostProps } from './animated-host-props';
import { useAnimatedRef } from './hooks/use-animated-ref';
import { useObservedScrollOffset } from './hooks/use-scroll-offset';

// One scroll event per frame, so an animation that follows the scroll has a value every frame
const EVERY_FRAME = 1;

export type IAnimatedScrollViewProps = Omit<
  IAnimatedHostProps<IScrollViewProps>,
  'ref'
> & {
  // Receives the scroll position of this view
  scrollViewOffset?: SharedValue<number>;
};

export type IAnimatedScrollViewComponentProps = ComponentProps<
  typeof AnimatedScrollView
>;

export const AnimatedScrollView = forwardRef<
  IHostInstance,
  IAnimatedScrollViewProps
>(function AnimatedScrollView({ scrollViewOffset, ...rest }, ref) {
  const animatedRef = useAnimatedRef();
  const attach = useCallback(
    (node: IHostInstance | null) => {
      if (node !== null) animatedRef(node);
      if (typeof ref === 'function') {
        const cleanup = ref(node);
        if (typeof cleanup === 'function') return cleanup;
      } else if (ref) ref.current = node;
    },
    [animatedRef, ref],
  );
  useObservedScrollOffset(
    animatedRef,
    scrollViewOffset,
    scrollViewOffset !== undefined,
  );
  return createElement('scroll-view', {
    scrollEventThrottle: EVERY_FRAME,
    ...rest,
    ref: attach,
  });
});
