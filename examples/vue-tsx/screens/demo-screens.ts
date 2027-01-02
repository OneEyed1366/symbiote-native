import type { Component } from 'vue';
import type {
  IScreenOptionsResolver,
  IVueScreenOptions,
} from '@symbiote-native/navigation/vue';
import { ROUTE_NAME } from '../routes';
import type { IRouteName } from '../routes';
import {
  DeepLinkingScreen,
  deepLinkingScreenOptions,
} from './DeepLinkingScreen';
import { DrawerDemoScreen, drawerDemoScreenOptions } from './DrawerDemoScreen';
import { EventsScreen, eventsScreenOptions } from './EventsScreen';
import { GesturesScreen, gesturesScreenOptions } from './GesturesScreen';
import {
  HeaderViewsScreen,
  headerViewsScreenOptions,
} from './HeaderViewsScreen';
import { NativeTabsScreen, nativeTabsScreenOptions } from './NativeTabsScreen';
import {
  NestedNavigatorsScreen,
  nestedNavigatorsScreenOptions,
} from './NestedNavigatorsScreen';
import {
  InsetsStatusBarScreen,
  insetsStatusBarScreenOptions,
} from './InsetsStatusBarScreen';
import {
  OverlayContainersScreen,
  overlayContainersScreenOptions,
} from './OverlayContainersScreen';
import {
  RuntimeConfigScreen,
  runtimeConfigScreenOptions,
} from './RuntimeConfigScreen';
import {
  StackTransitionsScreen,
  stackTransitionsScreenOptions,
} from './StackTransitionsScreen';
import {
  StatePersistenceScreen,
  statePersistenceScreenOptions,
} from './StatePersistenceScreen';
import { TabsDemoScreen, tabsDemoScreenOptions } from './TabsDemoScreen';
import {
  TransitionProgressScreen,
  transitionProgressScreenOptions,
} from './TransitionProgressScreen';
import { SafeAreaContextScreen } from './SafeAreaContextScreen';
import { PagerViewScreen } from './PagerViewScreen';
import { DateTimePickerScreen } from './DateTimePickerScreen';
import {
  PickerScreen,
  LottieScreen,
  WebViewScreen,
  SvgScreen,
  VectorIconsScreen,
} from './PackageViews';

type IDemoScreen = {
  name: IRouteName;
  component: Component;
  options: IVueScreenOptions | IScreenOptionsResolver;
};

// The recipe screens, App.tsx registers each one on the stack beside the older demos
export const DEMO_SCREENS: readonly IDemoScreen[] = [
  {
    name: ROUTE_NAME.NativeTabs,
    component: NativeTabsScreen,
    options: nativeTabsScreenOptions,
  },
  {
    name: ROUTE_NAME.HeaderViews,
    component: HeaderViewsScreen,
    options: headerViewsScreenOptions,
  },
  {
    name: ROUTE_NAME.Gestures,
    component: GesturesScreen,
    options: gesturesScreenOptions,
  },
  {
    name: ROUTE_NAME.Events,
    component: EventsScreen,
    options: eventsScreenOptions,
  },
  {
    name: ROUTE_NAME.OverlayContainers,
    component: OverlayContainersScreen,
    options: overlayContainersScreenOptions,
  },
  {
    name: ROUTE_NAME.TransitionProgress,
    component: TransitionProgressScreen,
    options: transitionProgressScreenOptions,
  },
  {
    name: ROUTE_NAME.InsetsStatusBar,
    component: InsetsStatusBarScreen,
    options: insetsStatusBarScreenOptions,
  },
  {
    name: ROUTE_NAME.StackTransitions,
    component: StackTransitionsScreen,
    options: stackTransitionsScreenOptions,
  },
  {
    name: ROUTE_NAME.RuntimeConfig,
    component: RuntimeConfigScreen,
    options: runtimeConfigScreenOptions,
  },
  {
    name: ROUTE_NAME.TabsDemo,
    component: TabsDemoScreen,
    options: tabsDemoScreenOptions,
  },
  {
    name: ROUTE_NAME.DrawerDemo,
    component: DrawerDemoScreen,
    options: drawerDemoScreenOptions,
  },
  {
    name: ROUTE_NAME.NestedNavigators,
    component: NestedNavigatorsScreen,
    options: nestedNavigatorsScreenOptions,
  },
  {
    name: ROUTE_NAME.DeepLinking,
    component: DeepLinkingScreen,
    options: deepLinkingScreenOptions,
  },
  {
    name: ROUTE_NAME.StatePersistence,
    component: StatePersistenceScreen,
    options: statePersistenceScreenOptions,
  },
  {
    name: ROUTE_NAME.PagerView,
    component: PagerViewScreen,
    options: packageOptions('Pager View'),
  },
  {
    name: ROUTE_NAME.DateTimePicker,
    component: DateTimePickerScreen,
    options: packageOptions('Date and time'),
  },
  {
    name: ROUTE_NAME.Picker,
    component: PickerScreen,
    options: packageOptions('Picker'),
  },
  {
    name: ROUTE_NAME.Lottie,
    component: LottieScreen,
    options: packageOptions('Lottie'),
  },
  {
    name: ROUTE_NAME.WebView,
    component: WebViewScreen,
    options: packageOptions('WebView'),
  },
  {
    name: ROUTE_NAME.Svg,
    component: SvgScreen,
    options: packageOptions('SVG'),
  },
  {
    name: ROUTE_NAME.VectorIcons,
    component: VectorIconsScreen,
    options: packageOptions('Vector Icons'),
  },
  {
    name: ROUTE_NAME.SafeAreaContext,
    component: SafeAreaContextScreen,
    options: packageOptions('Safe Area Context'),
  },
];

function packageOptions(title: string): IDemoScreen['options'] {
  return {
    title,
    headerShown: true,
    headerTintColor: '#5ec8f2',
    headerTranslucent: true,
    headerTitleColor: '#ffffff',
    headerStyle: { backgroundColor: '#0b1622' },
    headerUserInterfaceStyle: 'dark',
  };
}
