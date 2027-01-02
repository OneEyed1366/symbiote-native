import type { Snippet } from 'svelte';
import type { INativeFeedbackBackground } from '@symbiote-native/components';
import type { IPressableProps } from '../pressable/pressable-props';

// A single child, mirroring RN (TouchableNativeFeedback accepts only one View child) and
// React's/Vue's own ITouchableNativeFeedbackProps.
// `style` matches RN's TNF prop type (TouchableWithoutFeedback.js:122) and is never cloned
export type ITouchableNativeFeedbackProps = Omit<
  IPressableProps,
  'children'
> & {
  background?: INativeFeedbackBackground;
  useForeground?: boolean;
  children?: Snippet;
  // TouchableNativeFeedback.js:228 — forwarded to Pressability as `android_disableSound`. Named
  // differently from Pressable's own `android_disableSound`, matching vendor.
  touchSoundDisabled?: boolean;
};
