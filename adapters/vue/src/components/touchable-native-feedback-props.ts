// `children` comes from a slot (<prop_types_split_agnostic_vs_per_adapter>), not from props
// `style` is declared by RN (TouchableWithoutFeedback.js:122) but never cloned onto the child
import type { INativeFeedbackBackground } from '@symbiote-native/components';

import type { IPressableProps } from './pressable-props';

export type ITouchableNativeFeedbackProps = IPressableProps & {
  background?: INativeFeedbackBackground;
  useForeground?: boolean;
  // TouchableNativeFeedback.js:228 — forwarded to Pressability as `android_disableSound`. Named
  // differently from Pressable's own `android_disableSound`, matching vendor.
  touchSoundDisabled?: boolean;
};
