// Children arrive via content projection, and props follow `IAngularPressableInputs` over the tag
// `style` is declared by RN (TouchableWithoutFeedback.js:122) but never cloned onto the child
import type { INativeFeedbackBackground } from '@symbiote-native/components';

import type { IAngularPressableInputs } from '../pressable-props';

export type IAngularTouchableNativeFeedbackProps = IAngularPressableInputs & {
  background?: INativeFeedbackBackground;
  useForeground?: boolean;
};
