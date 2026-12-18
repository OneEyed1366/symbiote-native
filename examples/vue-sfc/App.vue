<!-- Canary app entry: the native stack navigator over every demo screen, starting at Menu -->
<!-- Menu lists four sections, each opens a hub with its stops; Details is reached by deep link -->
<script setup lang="ts">
import { ref, onMounted, onScopeDispose } from 'vue';
import { BackHandler } from '@symbiote-native/vue';
import {
  Screen,
  Stack,
  useLinkingIntegration,
} from '@symbiote-native/navigation/vue';
import type { INavigatorHandle } from '@symbiote-native/navigation/vue';
import { hide } from '@symbiote-native/splash-screen/vue';
import './App.css';
import './navigation.css';
import './package-screens.css';

import MenuScreen from './screens/MenuScreen.vue';
import CanaryScreen from './screens/CanaryScreen.vue';
import DetailsScreen from './screens/DetailsScreen.vue';
import HeaderOptionsScreen, {
  headerOptionsScreenOptions,
} from './screens/HeaderOptionsScreen.vue';
import SheetDemoScreen, {
  sheetDemoScreenOptions,
} from './screens/SheetDemoScreen.vue';
import HooksDemoScreen from './screens/HooksDemoScreen.vue';
import ApiPlaygroundScreen from './screens/ApiPlaygroundScreen.vue';
import BenchmarkScreen from './screens/BenchmarkScreen.vue';
import StyleShowcaseScreen from './screens/StyleShowcaseScreen.vue';
import DateTimePickerScreen from './screens/DateTimePickerScreen.vue';
import LottieScreen from './screens/LottieScreen.vue';
import WebViewScreen from './screens/WebViewScreen.vue';
import SvgScreen from './screens/SvgScreen.vue';
import VectorIconsScreen from './screens/VectorIconsScreen.vue';
import SafeAreaContextScreen from './screens/SafeAreaContextScreen.vue';
import PickerScreen from './screens/PickerScreen.vue';
import PagerViewScreen from './screens/PagerViewScreen.vue';
import ReanimatedScreen from './screens/ReanimatedScreen.vue';
import { DEMO_SCREENS } from './screens/demo-screens';
import { HUB_SCREENS } from './screens/hub-screens';
import { APP_LINKING_CONFIG } from './navigation-linking';
import { ROUTE_NAME } from './routes';
import { LINE_COLOR } from './navigation-lines';

// The linking hook takes the Ref of the Stack, as children mount before `onMounted` runs
const stackHandle = ref<INavigatorHandle | null>(null);
useLinkingIntegration(APP_LINKING_CONFIG, stackHandle);

// Without a handler the Android Back key on the lab screen took the app to the launcher
// At the root `canGoBack` is false and the system leaves the app as usual
const backSubscription = BackHandler.addEventListener(
  'hardwareBackPress',
  () => {
    const handle = stackHandle.value;
    if (handle === null || !handle.canGoBack()) return false;
    handle.pop();
    return true;
  },
);
onScopeDispose(() => backSubscription.remove());

onMounted(() => hide());
</script>

<template>
  <Stack
    ref="stackHandle"
    :initial-route-name="ROUTE_NAME.Menu"
  >
    <Screen
      :name="ROUTE_NAME.Menu"
      :component="MenuScreen"
      :options="{
        title: 'Navigation Demos',
        headerTranslucent: true,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
      }"
    />
    <Screen
      v-for="hub in HUB_SCREENS"
      :key="hub.name"
      :name="hub.name"
      :component="hub.component"
      :options="hub.options"
    />
    <Screen
      :name="ROUTE_NAME.Canary"
      :component="CanaryScreen"
      :options="{
        title: 'Symbiote Canary',
        headerShown: true,
        headerTranslucent: true,
        headerTintColor: LINE_COLOR.primitives,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
      }"
    />
    <Screen
      :name="ROUTE_NAME.Details"
      :component="DetailsScreen"
      :options="{
        title: 'Navigation Demo',
        headerTranslucent: true,
        headerTintColor: LINE_COLOR.primitives,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
        stackAnimation: 'slide_from_right',
        transitionDuration: 300,
      }"
    />
    <Screen
      :name="ROUTE_NAME.HeaderOptions"
      :component="HeaderOptionsScreen"
      :options="headerOptionsScreenOptions"
    />
    <Screen
      v-for="demo in DEMO_SCREENS"
      :key="demo.name"
      :name="demo.name"
      :component="demo.component"
      :options="demo.options"
    />
    <Screen
      :name="ROUTE_NAME.SheetDemo"
      :component="SheetDemoScreen"
      :options="sheetDemoScreenOptions"
    />
    <Screen
      :name="ROUTE_NAME.HooksDemo"
      :component="HooksDemoScreen"
      :options="{
        title: 'Hooks Demo',
        headerShown: true,
        headerTintColor: LINE_COLOR.introspection,
        headerTranslucent: true,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
      }"
    />
    <Screen
      :name="ROUTE_NAME.ApiPlayground"
      :component="ApiPlaygroundScreen"
      :options="{
        title: 'API Playground',
        headerShown: true,
        headerTintColor: LINE_COLOR.introspection,
        headerTranslucent: true,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
      }"
    />
    <Screen
      :name="ROUTE_NAME.PagerView"
      :component="PagerViewScreen"
      :options="{
        title: 'Pager View',
        headerShown: true,
        headerTintColor: LINE_COLOR.presentation,
      }"
    />
    <Screen
      :name="ROUTE_NAME.DateTimePicker"
      :component="DateTimePickerScreen"
      :options="{
        title: 'Date and time',
        headerShown: true,
        headerTintColor: LINE_COLOR.presentation,
      }"
    />
    <Screen
      :name="ROUTE_NAME.Picker"
      :component="PickerScreen"
      :options="{
        title: 'Picker',
        headerShown: true,
        headerTintColor: LINE_COLOR.presentation,
      }"
    />
    <Screen
      :name="ROUTE_NAME.Lottie"
      :component="LottieScreen"
      :options="{
        title: 'Lottie',
        headerShown: true,
        headerTintColor: LINE_COLOR.presentation,
      }"
    />
    <Screen
      :name="ROUTE_NAME.WebView"
      :component="WebViewScreen"
      :options="{
        title: 'WebView',
        headerShown: true,
        headerTintColor: LINE_COLOR.presentation,
      }"
    />
    <Screen
      :name="ROUTE_NAME.Svg"
      :component="SvgScreen"
      :options="{
        title: 'SVG',
        headerShown: true,
        headerTintColor: LINE_COLOR.styling,
      }"
    />
    <Screen
      :name="ROUTE_NAME.VectorIcons"
      :component="VectorIconsScreen"
      :options="{
        title: 'Vector Icons',
        headerShown: true,
        headerTintColor: LINE_COLOR.styling,
      }"
    />
    <Screen
      :name="ROUTE_NAME.SafeAreaContext"
      :component="SafeAreaContextScreen"
      :options="{
        title: 'Safe Area Context',
        headerShown: true,
        headerTintColor: LINE_COLOR.structure,
      }"
    />
    <Screen
      :name="ROUTE_NAME.Reanimated"
      :component="ReanimatedScreen"
      :options="{
        title: 'Reanimated',
        headerShown: true,
        headerTintColor: LINE_COLOR.performance,
        headerTranslucent: true,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
      }"
    />
    <Screen
      :name="ROUTE_NAME.Benchmark"
      :component="BenchmarkScreen"
      :options="{
        title: 'Benchmark',
        headerShown: true,
        headerTintColor: LINE_COLOR.performance,
        headerTranslucent: true,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
      }"
    />
    <Screen
      :name="ROUTE_NAME.StyleShowcase"
      :component="StyleShowcaseScreen"
      :options="{
        title: 'Styling showcase',
        headerShown: true,
        headerTintColor: LINE_COLOR.styling,
        headerTranslucent: true,
        headerTitleColor: '#ffffff',
        headerStyle: { backgroundColor: '#0b1622' },
        headerUserInterfaceStyle: 'dark',
      }"
    />
  </Stack>
</template>
