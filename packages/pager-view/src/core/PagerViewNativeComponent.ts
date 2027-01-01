import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
import { codegenNativeCommands } from '@symbiote-native/engine';
import type { CodegenTypes, HostComponent } from 'react-native';
import type { IStyleProp, IViewStyle } from '@symbiote-native/engine';
import type { IResponderProps } from '@symbiote-native/components';
type IViewProps = IResponderProps & {
  style?: IStyleProp<IViewStyle>;
  testID?: string;
  collapsable?: boolean;
};
export type IOnPageScrollEventData = Readonly<{
  position: CodegenTypes.Double;
  offset: CodegenTypes.Double;
}>;
export type IOnPageSelectedEventData = Readonly<{
  position: CodegenTypes.Double;
}>;
export type IOnPageScrollStateChangedEventData = Readonly<{
  pageScrollState: 'idle' | 'dragging' | 'settling';
}>;
type ICodegenNativeProps = Readonly<{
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
  onPageScroll?: CodegenTypes.DirectEventHandler<IOnPageScrollEventData>;
  onPageSelected?: CodegenTypes.DirectEventHandler<IOnPageSelectedEventData>;
  onPageScrollStateChanged?: CodegenTypes.DirectEventHandler<IOnPageScrollStateChangedEventData>;
}>;
export type INativeProps = IViewProps & ICodegenNativeProps;
export type INativeCommands = {
  setPage: (
    viewRef: import('@symbiote-native/engine').IHostInstance,
    selectedPage: CodegenTypes.Int32,
    animation: string,
  ) => void;
  setPageWithoutAnimation: (
    viewRef: import('@symbiote-native/engine').IHostInstance,
    selectedPage: CodegenTypes.Int32,
  ) => void;
  setScrollEnabledImperatively: (
    viewRef: import('@symbiote-native/engine').IHostInstance,
    scrollEnabled: boolean,
  ) => void;
};
export type ISetPageOptions = {
  animation?: 'scroll' | 'direct';
};
export type IPagerViewMethods = {
  setPage: (selectedPage: number, options?: ISetPageOptions) => void;
  setPageWithoutAnimation: (selectedPage: number) => void;
  setScrollEnabled: (scrollEnabled: boolean) => void;
  pagerView: import('@symbiote-native/engine').IHostInstance;
};
export type IPagerViewRef = import('@symbiote-native/engine').IHostInstance &
  IPagerViewMethods;
export type {
  ISetPageOptions as SetPageOptions,
  IPagerViewMethods as PagerViewMethods,
  IPagerViewRef as PagerViewRef,
  IOnPageScrollEventData as OnPageScrollEventData,
  IOnPageSelectedEventData as OnPageSelectedEventData,
  IOnPageScrollStateChangedEventData as OnPageScrollStateChangedEventData,
  INativeProps as NativeProps,
  INativeCommands as NativeCommands,
};
const commands = codegenNativeCommands<INativeCommands>({
  supportedCommands: [
    'setPage',
    'setPageWithoutAnimation',
    'setScrollEnabledImperatively',
  ],
});
export { commands as Commands };
export default codegenNativeComponent<ICodegenNativeProps>(
  'RNCViewPager',
) as HostComponent<INativeProps>;
