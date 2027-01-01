import { RUNTIME_FILE, runtimeFileOf } from './runtime-files.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { solidTarget } from './solid/target-setup.ts';
import type { IRuntimeSetup } from './write-port.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';
import { VUE_ADAPTER_MODULE } from './vue-sfc/adapter-omit.ts';

// What both bases of an Angular component import
const PORTED_PROPS_FILE = 'ported-props';

type ITargetSetup = IRuntimeSetup & {
  adapterModule: string;
  typeTwins?: IPackageState['typeTwins'];
  hookTwins?: IPackageState['hookTwins'];
};
// The token a child with no view answers a reading parent with, on Solid and Svelte
const CHILD_TOKEN_FILE = 'child-token';
const CHILD_KEY_FILES = ['child-key'];
const DRAWN_CHILD_FILES = [RUNTIME_FILE.PortedComponent, ...CHILD_KEY_FILES];
const CHILDREN_FILES = [
  CHILD_TOKEN_FILE,
  RUNTIME_FILE.Children,
  ...DRAWN_CHILD_FILES,
];
const childCompanions = (
  files: readonly string[],
): IRuntimeSetup['companions'] => ({
  Children: files,
  cloneElement: files,
  isValidElement: files,
});
const drawnChildCompanions = childCompanions(DRAWN_CHILD_FILES);
const SVELTE_PROPS_FILE = `${PORTED_PROPS_FILE}.svelte`;
// What the component of a kept class imports beside itself
const KEPT_ELEMENT_FILES = ['narrow-ref', RUNTIME_FILE.PortedComponent];

const HANDLE_MEMBER_FILE = 'handle-member';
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
  runtimeDir: '../../../../adapters/vue/src/port-runtime/',
  companions: {
    ...childCompanions(CHILD_KEY_FILES),
    keptElement: KEPT_ELEMENT_FILES,
    mountHandle: [RUNTIME_FILE.runEffect, HANDLE_MEMBER_FILE],
    DrawerLayout: ['drawer-view', 'drawer-state'],
  },
};
// The adapter a port imports and the folder its copied helpers come from
export const TARGET_SETUP: Readonly<Record<IPortTarget, ITargetSetup>> = {
  [PORT_TARGET.vueSfc]: vueTarget,
  [PORT_TARGET.vueTsx]: vueTarget,
  [PORT_TARGET.solid]: solidTarget,
  [PORT_TARGET.svelte]: {
    adapterModule: '@symbiote-native/svelte',
    typeTwins: NATIVE_TWINS,
    runtimeDir: '../../../../adapters/svelte/src/port-runtime/',
    companions: {
      ...drawnChildCompanions,
      createContextBridge: [
        'context-consumer',
        'context-provider',
        RUNTIME_FILE.mergeProps,
      ],
      mountHandle: [
        runtimeFileOf('runEffect', PORT_TARGET.svelte),
        HANDLE_MEMBER_FILE,
      ],
      textComponent: ['factory-text'],
      DrawerLayout: [
        'drawer-view',
        'drawer-state',
        'draw-node',
        'drawn-value',
        ...CHILDREN_FILES,
      ],
      keptElement: [
        ...KEPT_ELEMENT_FILES,
        ...CHILDREN_FILES,
        SVELTE_PROPS_FILE,
        'kept-view',
        'drawn-value',
        RUNTIME_FILE.mergeProps,
      ],
      DrawNode: [...KEPT_ELEMENT_FILES, ...CHILDREN_FILES, 'drawn-value'],
      NativeView: [
        'dynamic-native-view',
        ...KEPT_ELEMENT_FILES,
        ...CHILDREN_FILES,
        'drawn-value',
        'draw-node',
      ],
      asChild: CHILDREN_FILES,
      childElements: CHILDREN_FILES,
    },
  },
  [PORT_TARGET.angular]: {
    adapterModule: '@symbiote-native/angular',
    runtimeDir: '../../../../adapters/angular/src/port-runtime/',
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
    companions: {
      ...drawnChildCompanions,
      createState: [RUNTIME_FILE.createSetter],
      PortedElement: [PORTED_PROPS_FILE],
      PortedHeadless: [PORTED_PROPS_FILE],
      mountHandle: [RUNTIME_FILE.runEffect, HANDLE_MEMBER_FILE],
      KeptComponent: [
        ...KEPT_ELEMENT_FILES,
        PORTED_PROPS_FILE,
        RUNTIME_FILE.shownValue,
        RUNTIME_FILE.Children,
        ...CHILD_KEY_FILES,
      ],
      shownValue: [
        ...KEPT_ELEMENT_FILES,
        RUNTIME_FILE.Children,
        ...CHILD_KEY_FILES,
      ],
    },
  },
  // A React port copies no helper. `Ref<View>` types the ref to the host view
  [PORT_TARGET.react]: {
    adapterModule: '@symbiote-native/react',
    runtimeDir: './react/',
    typeTwins: { ...NATIVE_TWINS, View: 'IHostInstance' },
  },
};
