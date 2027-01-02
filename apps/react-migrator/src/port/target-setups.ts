import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { solidTarget } from './solid/target-setup.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';
import { VUE_ADAPTER_MODULE } from './vue-sfc/adapter-omit.ts';

type ITargetSetup = {
  adapterModule: string;
  typeTwins?: IPackageState['typeTwins'];
  hookTwins?: IPackageState['hookTwins'];
};

// Where `I${name}` is not what an adapter calls a `react-native` type. Its `View` props take these,
// and its `IGestureResponderHandlers` is the output of `PanResponder`, every handler required
const NATIVE_TWINS = {
  GestureResponderHandlers: 'IResponderProps',
  LayoutChangeEvent: 'ISymbioteEvent',
  // `<image>` styles are typed with the view style base in every adapter
  ImageStyle: 'IViewStyle',
};
const vueTarget = {
  adapterModule: VUE_ADAPTER_MODULE,
  typeTwins: { ...NATIVE_TWINS, ScrollViewProps: 'IScrollViewWrapperProps' },
};
// The adapter module and type/hook twins a port targets
export const TARGET_SETUP: Readonly<Record<IPortTarget, ITargetSetup>> = {
  [PORT_TARGET.vueSfc]: vueTarget,
  [PORT_TARGET.vueTsx]: vueTarget,
  [PORT_TARGET.solid]: solidTarget,
  [PORT_TARGET.svelte]: {
    adapterModule: '@symbiote-native/svelte',
    typeTwins: NATIVE_TWINS,
  },
  [PORT_TARGET.angular]: {
    adapterModule: '@symbiote-native/angular',
    // A tag takes children from the template, so Angular names its view props after the element
    typeTwins: {
      ...NATIVE_TWINS,
      ViewProps: 'IElementProps',
      ScrollViewProps: 'ScrollViewProps',
    },
    hookTwins: {
      useColorScheme: { name: 'ColorSchemeService', field: 'colorScheme' },
      useWindowDimensions: {
        name: 'WindowDimensionsService',
        field: 'dimensions',
      },
    },
  },
  // `Ref<View>` types the ref to the host view
  [PORT_TARGET.react]: {
    adapterModule: '@symbiote-native/react',
    typeTwins: { ...NATIVE_TWINS, View: 'IHostInstance' },
  },
};
