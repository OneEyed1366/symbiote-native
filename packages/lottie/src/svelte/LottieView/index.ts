import type {
  IStyleProp as StyleProp,
  IViewStyle as ViewStyle,
} from '@symbiote-native/svelte';
import type { LottieViewProps } from '../../core/types';
export type Props = LottieViewProps & {
  containerStyle?: StyleProp<ViewStyle>;
};
export type ILottieViewHandle = {
  play: (startFrame?: number, endFrame?: number) => void;
  reset: () => void;
  pause: () => void;
  resume: () => void;
};
export { default as LottieView } from './LottieView.svelte';
