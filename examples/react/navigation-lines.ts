import { ROUTE_NAME } from './routes';
import type { IRouteName } from './routes';

// The demo suite groups its tour screens into thematic "lines" — which part of the package each
// screen exercises, plus a Performance line for the benchmark stop and a Styling line for the
// CSS-compiler showcase — carried through MenuScreen's row badges, each demo screen's own line tag, and
// (where the native header/tab bar already takes a tint color) the OS chrome itself. One color per
// line replaces the single flat accent every row/button used to share. Kept in sync by hand with
// App.css's `:root` `--line-*` tokens — CSS custom properties and this module are different
// runtimes with no shared import path.
export const NAV_LINE = {
  Primitives: 'primitives',
  Presentation: 'presentation',
  Structure: 'structure',
  Introspection: 'introspection',
  Routing: 'routing',
  Performance: 'performance',
  Styling: 'styling',
} as const;

export type INavLine = (typeof NAV_LINE)[keyof typeof NAV_LINE];

export const LINE_COLOR: Record<INavLine, string> = {
  // React's own brand blue (react.dev's logo/accent blue) — CanaryScreen is the "every
  // @symbiote-native/react primitive" showcase, so its line wears React's actual color instead
  // of an arbitrary pick. Deliberately react.dev's more saturated #149eca, not the paler classic
  // #61dafb logo cyan — that shade sits too close to Presentation's #5ec8f2 below and the 5 lines
  // need to read apart from each other at a glance.
  [NAV_LINE.Primitives]: '#149eca',
  [NAV_LINE.Presentation]: '#5ec8f2',
  [NAV_LINE.Structure]: '#4fd1a5',
  [NAV_LINE.Introspection]: '#b18cf5',
  [NAV_LINE.Routing]: '#f2789a',
  // Amber — the only warm hue in the set, so a timing screen never reads as one of the
  // navigation lines at a glance.
  [NAV_LINE.Performance]: '#f5a524',
  // Yellow-green, the one wide hue gap the six lines above leave open — far enough from
  // Structure's mint (#4fd1a5) and Performance's amber (#f5a524) to read apart at badge size,
  // and the CSS showcase is not a navigation line either.
  [NAV_LINE.Styling]: '#a3d94f',
};

export type INavLineInfo = {
  line: INavLine;
  code: string;
  label: string;
};

// Section hubs only list stops, they are no stops themselves
export const HUB_ROUTE_NAME = [
  ROUTE_NAME.FrameworkHub,
  ROUTE_NAME.NavigationHub,
  ROUTE_NAME.PackagesHub,
  ROUTE_NAME.BenchmarksHub,
] as const satisfies readonly IRouteName[];

export type IHubRouteName = (typeof HUB_ROUTE_NAME)[number];

// Every route reachable from MenuScreen, minus Menu itself. Deliberately excludes Details — it's a
// plain push-target off Canary, not one of the 12 tour stops. StyleShowcase is the 12th and is
// React-only for now: it rides on top of the 11-stop tour the other canaries share, the way
// Angular carries its own ReactiveStyle and Probe screens. Porting it to the other five is open
// debt, recorded in the symbiote-sfc-style-compiler skill.
export type ITourRouteName = Exclude<
  IRouteName,
  typeof ROUTE_NAME.Menu | typeof ROUTE_NAME.Details | IHubRouteName
>;

export const ROUTE_LINE_INFO: Record<ITourRouteName, INavLineInfo> = {
  [ROUTE_NAME.Canary]: {
    line: NAV_LINE.Primitives,
    code: 'CN',
    label: 'PRIMITIVES LINE',
  },
  [ROUTE_NAME.HeaderOptions]: {
    line: NAV_LINE.Presentation,
    code: 'HD',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.HeaderViews]: {
    line: NAV_LINE.Presentation,
    code: 'HV',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.Gestures]: {
    line: NAV_LINE.Presentation,
    code: 'GS',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.SheetDemo]: {
    line: NAV_LINE.Presentation,
    code: 'SH',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.TabsDemo]: {
    line: NAV_LINE.Structure,
    code: 'TB',
    label: 'STRUCTURE LINE',
  },
  [ROUTE_NAME.NativeTabs]: {
    line: NAV_LINE.Structure,
    code: 'NT',
    label: 'STRUCTURE LINE',
  },
  [ROUTE_NAME.DrawerDemo]: {
    line: NAV_LINE.Structure,
    code: 'DR',
    label: 'STRUCTURE LINE',
  },
  [ROUTE_NAME.NestedNavigators]: {
    line: NAV_LINE.Structure,
    code: 'NN',
    label: 'STRUCTURE LINE',
  },
  [ROUTE_NAME.HooksDemo]: {
    line: NAV_LINE.Introspection,
    code: 'HK',
    label: 'INTROSPECTION LINE',
  },
  [ROUTE_NAME.OverlayContainers]: {
    line: NAV_LINE.Structure,
    code: 'OC',
    label: 'STRUCTURE LINE',
  },
  [ROUTE_NAME.Events]: {
    line: NAV_LINE.Introspection,
    code: 'EV',
    label: 'INTROSPECTION LINE',
  },
  [ROUTE_NAME.TransitionProgress]: {
    line: NAV_LINE.Introspection,
    code: 'TP',
    label: 'INTROSPECTION LINE',
  },
  [ROUTE_NAME.InsetsStatusBar]: {
    line: NAV_LINE.Presentation,
    code: 'IS',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.StackTransitions]: {
    line: NAV_LINE.Routing,
    code: 'ST',
    label: 'ROUTING LINE',
  },
  [ROUTE_NAME.RuntimeConfig]: {
    line: NAV_LINE.Introspection,
    code: 'RC',
    label: 'INTROSPECTION LINE',
  },
  [ROUTE_NAME.DeepLinking]: {
    line: NAV_LINE.Routing,
    code: 'DL',
    label: 'ROUTING LINE',
  },
  [ROUTE_NAME.StatePersistence]: {
    line: NAV_LINE.Routing,
    code: 'SP',
    label: 'ROUTING LINE',
  },
  [ROUTE_NAME.ApiPlayground]: {
    line: NAV_LINE.Introspection,
    code: 'AP',
    label: 'INTROSPECTION LINE',
  },
  [ROUTE_NAME.Benchmark]: {
    line: NAV_LINE.Performance,
    code: 'BM',
    label: 'PERFORMANCE LINE',
  },
  [ROUTE_NAME.JsiNavigationCost]: {
    line: NAV_LINE.Performance,
    code: 'JS',
    label: 'PERFORMANCE LINE',
  },
  [ROUTE_NAME.StyleShowcase]: {
    line: NAV_LINE.Styling,
    code: 'ST',
    label: 'STYLING LINE',
  },
  [ROUTE_NAME.SafeAreaContext]: {
    line: NAV_LINE.Structure,
    code: 'SA',
    label: 'STRUCTURE LINE',
  },
  [ROUTE_NAME.Picker]: {
    line: NAV_LINE.Presentation,
    code: 'PK',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.Lottie]: {
    line: NAV_LINE.Presentation,
    code: 'LT',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.WebView]: {
    line: NAV_LINE.Presentation,
    code: 'WV',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.Svg]: {
    line: NAV_LINE.Presentation,
    code: 'SV',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.VectorIcons]: {
    line: NAV_LINE.Presentation,
    code: 'VI',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.DateTimePicker]: {
    line: NAV_LINE.Presentation,
    code: 'DT',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.PagerView]: {
    line: NAV_LINE.Presentation,
    code: 'PV',
    label: 'PRESENTATION LINE',
  },
  [ROUTE_NAME.Reanimated]: {
    line: NAV_LINE.Performance,
    code: 'RA',
    label: 'PERFORMANCE LINE',
  },
};
