import { ROUTE_NAME } from '../routes';
import { DateScreen, WheelScreen } from './package-controls';
import { SafeAreaScreen, PagerScreen } from './package-layout';
import {
  AnimationScreen,
  BrowserScreen,
  DrawingScreen,
  GlyphScreen,
} from './package-media';

export const PACKAGE_SCREENS = [
  {
    name: ROUTE_NAME.SafeAreaContext,
    title: 'Safe Area',
    component: SafeAreaScreen,
  },
  { name: ROUTE_NAME.PagerView, title: 'Pager View', component: PagerScreen },
  {
    name: ROUTE_NAME.DateTimePicker,
    title: 'Date and time',
    component: DateScreen,
  },
  { name: ROUTE_NAME.Picker, title: 'Picker', component: WheelScreen },
  { name: ROUTE_NAME.Lottie, title: 'Lottie', component: AnimationScreen },
  { name: ROUTE_NAME.WebView, title: 'WebView', component: BrowserScreen },
  { name: ROUTE_NAME.Svg, title: 'SVG', component: DrawingScreen },
  {
    name: ROUTE_NAME.VectorIcons,
    title: 'Vector Icons',
    component: GlyphScreen,
  },
];
