import { RUNTIME_FILE } from '../runtime-files.ts';

const CHILDREN_FILES = [
  'child-token',
  RUNTIME_FILE.Children,
  RUNTIME_FILE.PortedComponent,
  'child-key',
];
const KEPT_ELEMENT_FILES = ['narrow-ref', RUNTIME_FILE.PortedComponent];
const SOLID_DRAW_FILES = [
  ...KEPT_ELEMENT_FILES,
  ...CHILDREN_FILES,
  RUNTIME_FILE.PortedChild,
];
const NATIVE_VIEW_FILES = [
  RUNTIME_FILE.DrawNode,
  RUNTIME_FILE.keptElement,
  ...SOLID_DRAW_FILES,
];
const drawnChildCompanions = Object.fromEntries(
  ['Children', 'cloneElement', 'isValidElement'].map(name => [
    name,
    [RUNTIME_FILE.PortedComponent, 'child-key'],
  ]),
);

export const solidTarget = {
  adapterModule: '@symbiote-native/solid',
  typeTwins: {
    GestureResponderHandlers: 'IResponderProps',
    LayoutChangeEvent: 'ISymbioteEvent',
    ImageStyle: 'IViewStyle',
  },
  runtimeDir: '../../../../adapters/solid/src/port-runtime/',
  hookTwins: {
    useColorScheme: { name: 'createColorScheme' },
    useWindowDimensions: { name: 'createWindowDimensions' },
  },
  companions: {
    ...drawnChildCompanions,
    createState: [RUNTIME_FILE.createSetter],
    keptElement: SOLID_DRAW_FILES,
    DrawNode: [RUNTIME_FILE.keptElement, ...SOLID_DRAW_FILES],
    NativeView: NATIVE_VIEW_FILES,
    DrawerLayout: [
      'drawer-view',
      'drawer-state',
      RUNTIME_FILE.NativeView,
      ...NATIVE_VIEW_FILES,
    ],
    PortedChild: CHILDREN_FILES,
    childElements: CHILDREN_FILES,
    asChild: CHILDREN_FILES,
  },
};
