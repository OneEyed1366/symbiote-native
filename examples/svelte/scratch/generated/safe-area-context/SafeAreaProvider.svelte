<script lang="ts">
import { forwardAttachments, hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { Dimensions } from '@symbiote-native/svelte';
import './NativeSafeAreaProvider';
import { SafeAreaCornerAdaptedInsetsContext, SafeAreaFrameContext, SafeAreaInsetsContext, pickInsets, styles, useParentSafeAreaFrame, useParentSafeAreaInsets } from './SafeAreaContext';
import type { CornerAdaptedInsets } from './SafeArea.types';
import type { EdgeInsets } from './SafeArea.types';
import type { InsetChangedEvent } from './SafeArea.types';
import type { Rect } from './SafeArea.types';
import type { SafeAreaProviderProps } from './SafeAreaContext';

let {
  initialMetrics,
  initialSafeAreaInsets,
  style,
  children,
  ...others
}: SafeAreaProviderProps = $props();
const parentInsets = useParentSafeAreaInsets();
const parentFrame = useParentSafeAreaFrame();
const parentCornerInsets = SafeAreaCornerAdaptedInsetsContext.read();
let insets = $state.raw<EdgeInsets | null>(initialMetrics?.insets ?? initialSafeAreaInsets ?? parentInsets.current ?? null);
let cornerInsets = $state.raw<CornerAdaptedInsets | null>(initialMetrics ? {
  vertical: initialMetrics.verticalCornerAdaptedInsets ?? initialMetrics.insets,
  horizontal: initialMetrics.horizontalCornerAdaptedInsets ?? initialMetrics.insets
} : initialSafeAreaInsets ? {
  vertical: initialSafeAreaInsets,
  horizontal: initialSafeAreaInsets
} : parentCornerInsets.current);
let frame = $state.raw<Rect>(initialMetrics?.frame ?? parentFrame.current ?? {
  x: 0,
  y: 0,
  width: Dimensions.get('window').width,
  height: Dimensions.get('window').height
});
const onInsetsChange = (event: InsetChangedEvent) => {
  const {
    nativeEvent: {
      frame: nextFrame,
      insets: nextInsets,
      verticalCornerAdaptedInsets: nextVerticalInsets = nextInsets,
      horizontalCornerAdaptedInsets: nextHorizontalInsets = nextInsets
    }
  } = event;
  frame = (curFrame => {
    if (nextFrame && (nextFrame.height !== curFrame.height || nextFrame.width !== curFrame.width || nextFrame.x !== curFrame.x || nextFrame.y !== curFrame.y)) {
      return nextFrame;
    } else {
      return curFrame;
    }
  })(frame);
  insets = (curInsets => pickInsets(curInsets, nextInsets))(insets);
  cornerInsets = (curInsets => {
    const vertical = pickInsets(curInsets?.vertical ?? null, nextVerticalInsets);
    const horizontal = pickInsets(curInsets?.horizontal ?? null, nextHorizontalInsets);
    if (curInsets && vertical === curInsets.vertical && horizontal === curInsets.horizontal) {
      return curInsets;
    }
    return {
      vertical,
      horizontal
    };
  })(cornerInsets);
};
const cornerInsetsValue = $derived.by(() => cornerInsets ?? (insets != null ? {
  vertical: insets,
  horizontal: insets
} : null));
SafeAreaFrameContext.provide({
  get current() {
    return frame;
  }
});
SafeAreaInsetsContext.provide({
  get current() {
    return insets;
  }
});
SafeAreaCornerAdaptedInsetsContext.provide({
  get current() {
    return cornerInsetsValue;
  }
});
</script>

<svelte:element this={'RNCSafeAreaProvider'} {@attach hostProps({
  style: [styles.fill, style],
  onInsetsChange: onInsetsChange,
  ...others
})} {@attach forwardAttachments(() => others)}>
  {#if insets != null}
    {@render children?.()}
  {/if}
</svelte:element>
