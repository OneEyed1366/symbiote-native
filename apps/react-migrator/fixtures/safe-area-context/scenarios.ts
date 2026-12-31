// What upstream paints per scenario, read by the upstream React test and by every port's test
import { componentOf, isSymbioteNode } from '@symbiote-native/engine';

// The view a caller's ref lands on in upstream, per ref scenario
export const SAFE_AREA_REF = {
  view: 'RNCSafeAreaView',
  provider: 'RNCSafeAreaProvider',
  // `withSafeAreaInsets` hands the ref on to the wrapped component, which puts it on its text
  wrapped: 'RCTText',
} as const;

export const viewNameOf = (handle: unknown): string =>
  isSymbioteNode(handle) ? componentOf(handle) : `no host node, a ${typeof handle}`;

const INSETS = { top: 47, right: 0, bottom: 34, left: 0 };

export const SAFE_AREA_CORNER = {
  // Only the vertical axis is given, so the horizontal one falls back to the regular insets
  metrics: {
    insets: INSETS,
    frame: { x: 0, y: 0, width: 390, height: 844 },
    verticalCornerAdaptedInsets: { ...INSETS, top: 59 },
  },
  cornerEvent: {
    insets: { ...INSETS, top: 50 },
    verticalCornerAdaptedInsets: { ...INSETS, top: 62 },
    horizontalCornerAdaptedInsets: { ...INSETS, right: 12 },
  },
  // It carries no corner insets, so both axes move with the regular ones
  plainEvent: { insets: { ...INSETS, top: 53 } },
};

// The deprecated `initialSafeAreaInsets`, with values no `initialMetrics` here has
export const SAFE_AREA_INITIAL_INSETS = { top: 33, right: 7, bottom: 34, left: 0 };

// What a `SafeAreaListener` is sent, and what its `onChange` gets of that
export const SAFE_AREA_LISTENER = {
  event: { ...SAFE_AREA_CORNER.cornerEvent, frame: SAFE_AREA_CORNER.metrics.frame },
  change: {
    insets: SAFE_AREA_CORNER.cornerEvent.insets,
    frame: SAFE_AREA_CORNER.metrics.frame,
  },
};

type ISide = { top: number; right: number };

export const cornerLabel = (plain: ISide, vertical: ISide, horizontal: ISide): string =>
  `plain=${plain.top} vertical=${vertical.top} side=${horizontal.right}`;

export const SAFE_AREA_SCREEN = {
  fromInitialInsets:
    '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "plain=33 vertical=33 side=7")))',
  listener: '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "listening")))',
  cornerMounted:
    '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "plain=47 vertical=59 side=0")))',
  cornerAfterEvent:
    '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "plain=50 vertical=62 side=12")))',
  cornerAfterPlainEvent:
    '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "plain=53 vertical=53 side=0")))',
  mounted: '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "top=47 w=390")))',
  afterInsetsEvent: '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "top=59 w=430")))',
  afterFramelessEvent: '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "top=59 w=390")))',
  consumer: '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "consumer top=47")))',
  withInsets: '#surface(RNCSafeAreaProvider(RCTText(RCTRawText "hoc top=47 label=a")))',
  viewChildren: '#surface(RNCSafeAreaProvider(RNCSafeAreaView(RCTText(RCTRawText "inside"))))',
  nested:
    '#surface(RNCSafeAreaProvider(RNCSafeAreaProvider(RCTText(RCTRawText "top=47 w=390"))))',
} as const;
