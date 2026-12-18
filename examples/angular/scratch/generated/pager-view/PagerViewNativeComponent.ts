import { codegenNativeComponent } from '@symbiote-native/angular';
import { codegenNativeCommands } from '@symbiote-native/engine';
import type { CodegenTypes, HostComponent } from 'react-native';
import type { IElementProps as ViewProps } from '@symbiote-native/angular';
export type OnPageScrollEventData = Readonly<{
  position: CodegenTypes.Double;
  offset: CodegenTypes.Double;
}>;
export type OnPageSelectedEventData = Readonly<{
  position: CodegenTypes.Double;
}>;
export type OnPageScrollStateChangedEventData = Readonly<{
  pageScrollState: 'idle' | 'dragging' | 'settling';
}>;
export interface NativeProps extends ViewProps {
  scrollEnabled?: CodegenTypes.WithDefault<boolean, true>;
  layoutDirection?: CodegenTypes.WithDefault<'ltr' | 'rtl', 'ltr'>;
  initialPage?: CodegenTypes.Int32;
  orientation?: CodegenTypes.WithDefault<
    'horizontal' | 'vertical',
    'horizontal'
  >;
  offscreenPageLimit?: CodegenTypes.Int32;
  pageMargin?: CodegenTypes.Int32;
  overScrollMode?: CodegenTypes.WithDefault<
    'auto' | 'always' | 'never',
    'auto'
  >;
  overdrag?: CodegenTypes.WithDefault<boolean, false>;
  keyboardDismissMode?: CodegenTypes.WithDefault<'none' | 'on-drag', 'none'>;
  onPageScroll?: CodegenTypes.DirectEventHandler<OnPageScrollEventData>;
  onPageSelected?: CodegenTypes.DirectEventHandler<OnPageSelectedEventData>;
  onPageScrollStateChanged?: CodegenTypes.DirectEventHandler<OnPageScrollStateChangedEventData>;
}
export type PagerViewViewType = HostComponent<NativeProps>;
export interface NativeCommands {
  setPage: (
    viewRef: import('@symbiote-native/angular').IHostInstance,
    selectedPage: CodegenTypes.Int32,
    animation: string,
  ) => void;
  setPageWithoutAnimation: (
    viewRef: import('@symbiote-native/angular').IHostInstance,
    selectedPage: CodegenTypes.Int32,
  ) => void;
  setScrollEnabledImperatively: (
    viewRef: import('@symbiote-native/angular').IHostInstance,
    scrollEnabled: boolean,
  ) => void;
}
const commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: [
    'setPage',
    'setPageWithoutAnimation',
    'setScrollEnabledImperatively',
  ],
});
export { commands as Commands };
export default codegenNativeComponent<NativeProps>(
  'RNCViewPager',
) as HostComponent<NativeProps>;
