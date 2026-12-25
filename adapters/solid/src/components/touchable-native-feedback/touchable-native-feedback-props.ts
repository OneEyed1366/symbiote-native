// Single `children` subtree with no press-state render prop, since RN accepts only one child
// `style` is declared by RN (TouchableWithoutFeedback.js:122) but never cloned onto the child
import type { INativeFeedbackBackground } from '@symbiote-native/components';

import type { JSX } from '../../jsx-runtime';
import type { IPressableProps } from '../pressable-props';

export type ITouchableNativeFeedbackProps = Omit<
  IPressableProps,
  'children'
> & {
  background?: INativeFeedbackBackground;
  useForeground?: boolean;
  children?: JSX.Element;
  // TouchableNativeFeedback.js:228 — forwarded to Pressability as `android_disableSound`. Named
  // differently from Pressable's own `android_disableSound`, matching vendor.
  touchSoundDisabled?: boolean;
};
