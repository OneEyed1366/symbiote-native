/**
 * Canary app entry: the native stack navigator over every demo screen, starting at Menu
 * Menu lists four sections, each opens a hub with its stops; Details is reached only by deep link
 *
 * @format
 */

import { useEffect, useState } from 'react';
import { BackHandler } from '@symbiote-native/react';
import {
  Stack,
  useLinkingIntegration,
} from '@symbiote-native/navigation/react';
import type {
  ILinkingConfig,
  INavigatorHandle,
} from '@symbiote-native/navigation/react';
import { MenuScreen } from './screens/MenuScreen';
import { HUB_SCREENS } from './screens/SectionHubScreen';
import { CanaryScreen } from './screens/CanaryScreen';
import { DetailsScreen } from './screens/DetailsScreen';
import {
  HeaderOptionsScreen,
  headerOptionsScreenOptions,
} from './screens/HeaderOptionsScreen';
import {
  SheetDemoScreen,
  sheetDemoScreenOptions,
} from './screens/SheetDemoScreen';
import { DEMO_SCREENS } from './screens/demo-screens';
import { HooksDemoScreen } from './screens/HooksDemoScreen';
import { ApiPlaygroundScreen } from './screens/ApiPlaygroundScreen';
import { BenchmarkScreen } from './screens/BenchmarkScreen';
import { JsiNavigationCostScreen } from './screens/JsiNavigationCostScreen';
import { ReanimatedScreen } from './screens/ReanimatedScreen';
import { StyleShowcaseScreen } from './screens/StyleShowcaseScreen';
import { APP_LINKING_CONFIG } from './navigation-linking';
import { ROUTE_NAME } from './routes';
import { LINE_COLOR } from './navigation-lines';
import { hide } from '@symbiote-native/splash-screen/react';
import './App.css';
import './package-screens.css';

// `useLinkingIntegration` needs a real `INavigatorHandle`, but a ref is attached during commit
// Mounting this as a child once `handle` is set, т.к. a ref read in the render body is null
function LinkingRunner({
  handle,
  config,
}: {
  handle: INavigatorHandle;
  config: ILinkingConfig;
}): null {
  useLinkingIntegration(config, handle);
  return null;
}

// Without a handler the Android Back key on the lab screen took the app to the launcher
// At the root `canGoBack` is false and the system leaves the app as usual
function BackRunner({ handle }: { handle: INavigatorHandle }): null {
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!handle.canGoBack()) return false;
      handle.pop();
      return true;
    });
    return () => subscription.remove();
  }, [handle]);
  return null;
}

function App() {
  const [stackHandle, setStackHandle] = useState<INavigatorHandle | null>(null);

  useEffect(() => {
    hide();
  }, []);

  return (
    <>
      <Stack ref={setStackHandle} initialRouteName={ROUTE_NAME.Menu}>
        <Stack.Screen
          name={ROUTE_NAME.Menu}
          component={MenuScreen}
          options={{
            title: 'Navigation Demos',
            headerTranslucent: true,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
        {HUB_SCREENS.map(hub => (
          <Stack.Screen
            key={hub.name}
            name={hub.name}
            component={hub.component}
            options={hub.options}
          />
        ))}
        <Stack.Screen
          name={ROUTE_NAME.Canary}
          component={CanaryScreen}
          options={{
            title: 'Symbiote Canary',
            headerShown: true,
            headerTranslucent: true,
            headerTintColor: LINE_COLOR.primitives,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
        <Stack.Screen
          name={ROUTE_NAME.Details}
          component={DetailsScreen}
          options={{
            title: 'Navigation Demo',
            headerTranslucent: true,
            headerTintColor: LINE_COLOR.primitives,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
            // Pinned, `default` resolves to a native transition of about 480ms
            stackAnimation: 'slide_from_right',
            transitionDuration: 300,
          }}
        />
        <Stack.Screen
          name={ROUTE_NAME.HeaderOptions}
          component={HeaderOptionsScreen}
          options={headerOptionsScreenOptions}
        />
        {DEMO_SCREENS.map(demo => (
          <Stack.Screen
            key={demo.name}
            name={demo.name}
            component={demo.component}
            options={demo.options}
          />
        ))}
        <Stack.Screen
          name={ROUTE_NAME.SheetDemo}
          component={SheetDemoScreen}
          options={sheetDemoScreenOptions}
        />
        <Stack.Screen
          name={ROUTE_NAME.HooksDemo}
          component={HooksDemoScreen}
          options={{
            title: 'Hooks Demo',
            headerShown: true,
            headerTintColor: LINE_COLOR.introspection,
            headerTranslucent: true,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
        <Stack.Screen
          name={ROUTE_NAME.ApiPlayground}
          component={ApiPlaygroundScreen}
          options={{
            title: 'API Playground',
            headerShown: true,
            headerTintColor: LINE_COLOR.introspection,
            headerTranslucent: true,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
        <Stack.Screen
          name={ROUTE_NAME.JsiNavigationCost}
          component={JsiNavigationCostScreen}
          options={{
            title: 'JSI navigation cost',
            headerShown: true,
            headerTintColor: LINE_COLOR.performance,
            headerTranslucent: true,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
        <Stack.Screen
          name={ROUTE_NAME.Reanimated}
          component={ReanimatedScreen}
          options={{
            title: 'Reanimated',
            headerShown: true,
            headerTintColor: LINE_COLOR.performance,
            headerTranslucent: true,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
        <Stack.Screen
          name={ROUTE_NAME.Benchmark}
          component={BenchmarkScreen}
          options={{
            title: 'Benchmark',
            headerShown: true,
            headerTintColor: LINE_COLOR.performance,
            headerTranslucent: true,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
        <Stack.Screen
          name={ROUTE_NAME.StyleShowcase}
          component={StyleShowcaseScreen}
          options={{
            title: 'Styling showcase',
            headerShown: true,
            headerTintColor: LINE_COLOR.styling,
            headerTranslucent: true,
            headerTitleColor: '#ffffff',
            headerStyle: { backgroundColor: '#0b1622' },
            headerUserInterfaceStyle: 'dark',
          }}
        />
      </Stack>
      {stackHandle !== null && (
        <>
          <LinkingRunner handle={stackHandle} config={APP_LINKING_CONFIG} />
          <BackRunner handle={stackHandle} />
        </>
      )}
    </>
  );
}

export default App;
