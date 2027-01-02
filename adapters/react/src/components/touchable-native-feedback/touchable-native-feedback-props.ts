// `children` is framework-specific and narrowed to one child, as RN enforces with `Children.only`
// `style` is declared by RN (TouchableWithoutFeedback.js:122) but never cloned onto the child
import type { ReactNode } from 'react';
import type { INativeFeedbackBackground } from '@symbiote-native/components';

import type { IPressableProps } from '../pressable/pressable-props';

export type ITouchableNativeFeedbackProps = Omit<
  IPressableProps,
  'children'
> & {
  background?: INativeFeedbackBackground;
  useForeground?: boolean;
  // A single child, as RN enforces with `React.Children.only`.
  children?: ReactNode;
  // TouchableNativeFeedback.js:228 — forwarded to Pressability as `android_disableSound`. Named
  // differently from Pressable's own `android_disableSound`, matching vendor.
  touchSoundDisabled?: boolean;
};
