// What the oracle cannot read off a package: our own names, and the hand tests that stay behind
import type { IPortTarget } from '../port/targets.ts';

export type IOraclePackage = {
  // The upstream package, installed beside our hand port in `packages/<name>`
  upstream: string;
  // Per target: the name our hand test imports -> the name the generated copy exports it under
  renames: Partial<Record<IPortTarget, Record<string, string>>>;
  // The same for every run, upstream's too: a name we spell without upstream's leading `_`
  everyRun?: Record<string, string>;
  // For a package with more than one surface, one oracle entry per surface:
  // the folder under `packages/` when it is not the entry's name,
  package?: string;
  // upstream's entry for the surface, relative to its `src`,
  entry?: string;
  // and the folder of our hand port that stands for it, `core` unless named
  surface?: string;
  // An upstream package that a port of ours already has by hand -> its name in this repo
  siblings?: Record<string, string>;
  // A hand test, relative to our `src/`, with the reason it is not run
  skipped: Record<string, string>;
};

const INLINE_SVELTE_APP =
  'compiles an inline Svelte app that imports our rune by path, which the oracle cannot send to the copy; the scenarios cover the hook';

const NAVIGATION_BAR_STACK =
  'mocks our `entries-stack`, which upstream keeps inside `NavigationBar`; `scenarios/navigation-bar` covers the stack';

const BOOTSPLASH_PACKAGE_MOCK =
  'mocks `react-native-bootsplash`, the package the copy is, so the copy has nothing left to call; `scenarios/splash-screen` covers the hook';

const twinUnitMock = (unit: string, scenarios: string): string =>
  `mocks our \`core/${unit}\`, which is upstream's whole unit, and the hooks are built inside it; \`scenarios/${scenarios}\` covers them`;

const CALENDAR_HOOK_TESTS = [
  'react/use-calendar-permissions.test.tsx',
  'react/use-reminders-permissions.test.tsx',
  'vue/use-calendar-permissions.test.ts',
  'vue/use-reminders-permissions.test.ts',
  'solid/use-calendar-permissions.test.tsx',
  'solid/use-reminders-permissions.test.tsx',
  'svelte/use-calendar-permissions.smoke.test.ts',
  'svelte/use-reminders-permissions.smoke.test.ts',
  'angular/services/calendar-permissions.service/calendar-permissions.service.test.ts',
  'angular/services/reminders-permissions.service/reminders-permissions.service.test.ts',
];

// Each mocks a unit of our own port, which upstream builds inside its hooks
const AUDIO_UNIT_TESTS = [
  'core/audio-player-controller.test.ts',
  'core/audio-playlist-controller.test.ts',
  'core/audio-recorder-controller.test.ts',
  'core/audio-recorder-polling.test.ts',
  'core/audio-recorder-state.test.ts',
  'core/audio-recorder-status.test.ts',
  'core/audio-sample-listener.test.ts',
  'core/audio-stream-controller.test.ts',
  'core/audio-stream-hooks.test.ts',
  'core/audio-stream-lifecycle.test.ts',
  'core/audio-stream-subscription.test.ts',
  ...[
    'player',
    'player-status',
    'playlist',
    'playlist-status',
    'recorder',
    'sample-listener',
    'stream',
  ].flatMap(hook => [
    `react/use-audio-${hook}.test.tsx`,
    `solid/use-audio-${hook}.test.tsx`,
    `vue/use-audio-${hook}.test.ts`,
    `svelte/use-audio-${hook}.smoke.test.ts`,
    `angular/inject-audio-${hook}.test.ts`,
  ]),
  'svelte/use-audio-recorder-state.smoke.test.ts',
  'angular/inject-audio-recorder-state.test.ts',
];

export const ORACLE_PACKAGES: Record<string, IOraclePackage> = {
  battery: {
    upstream: 'expo-battery',
    renames: {
      solid: {
        createBatteryLevel: 'useBatteryLevel',
        createBatteryState: 'useBatteryState',
        createLowPowerMode: 'useLowPowerMode',
        createPowerState: 'usePowerState',
      },
    },
    skipped: {
      'core/power-state.test.ts':
        'tests `watchPowerState`, our own helper: upstream has this only inside `usePowerState`',
    },
  },
  network: {
    upstream: 'expo-network',
    renames: { solid: { createNetworkState: 'useNetworkState' } },
    skipped: {},
  },
  asset: {
    upstream: 'expo-asset',
    renames: { solid: { createAssets: 'useAssets' } },
    skipped: {},
  },
  brightness: {
    upstream: 'expo-brightness',
    renames: { solid: { createPermissions: 'usePermissions' } },
    skipped: {},
  },
  cellular: {
    upstream: 'expo-cellular',
    renames: { solid: { createPermissions: 'usePermissions' } },
    skipped: {},
  },
  audio: {
    upstream: 'expo-audio',
    renames: {},
    siblings: { 'expo-asset': '@symbiote-native/asset' },
    skipped: {
      'core/audio-module.test.ts':
        'fakes the native module without the player classes, which upstream patches while it loads; `scenarios/audio` covers it',
      ...Object.fromEntries(
        AUDIO_UNIT_TESTS.map(file => [
          file,
          'mocks a unit of our own port, which upstream has inside its hooks; `scenarios/audio` covers them',
        ]),
      ),
    },
  },
  font: {
    upstream: 'expo-font',
    renames: { solid: { createFonts: 'useFonts' } },
    siblings: { 'expo-asset': '@symbiote-native/asset' },
    skipped: Object.fromEntries(
      [
        'react/hooks/use-fonts/use-fonts.test.tsx',
        'solid/primitives/create-fonts.test.ts',
        'svelte/runes/use-fonts.test.ts',
        'vue/composables/use-fonts/use-fonts.test.ts',
        'angular/services/fonts.service/fonts.service.test.ts',
      ].map(file => [
        file,
        'mocks `core` with `isFontMapLoaded`, a helper of our own port that upstream lacks; `scenarios/font` covers `useFonts`',
      ]),
    ),
  },
  localization: {
    upstream: 'expo-localization',
    renames: {
      solid: {
        createLocales: 'useLocales',
        createCalendars: 'useCalendars',
      },
    },
    skipped: {},
  },
  'navigation-bar': {
    upstream: 'expo-navigation-bar',
    renames: { solid: { createVisibility: 'useVisibility' } },
    skipped: {
      'core/entries-stack.test.ts':
        'tests our `entries-stack`, which upstream keeps inside `NavigationBar`',
      'core/navigation-bar.test.ts':
        'tests our `setHidden` export and a guard on `addVisibilityListener`, which upstream has neither of; `scenarios/navigation-bar` covers the calls',
      'react/navigation-bar.test.tsx': NAVIGATION_BAR_STACK,
      'vue/navigation-bar.test.ts': NAVIGATION_BAR_STACK,
      'solid/navigation-bar.test.tsx': NAVIGATION_BAR_STACK,
      'angular/navigation-bar.test.ts': NAVIGATION_BAR_STACK,
      'svelte/navigation-bar.smoke.test.ts': NAVIGATION_BAR_STACK,
      'svelte/use-visibility.svelte.test.ts': INLINE_SVELTE_APP,
      'angular/navigation-bar-visibility.service.test.ts':
        'reads the visibility through our `NavigationBarVisibilityService`, which upstream has no class for; the scenarios cover `useVisibility`',
    },
  },
  notifications: {
    upstream: 'expo-notifications',
    renames: {
      solid: { createLastNotificationResponse: 'useLastNotificationResponse' },
    },
    siblings: { 'expo-application': '@symbiote-native/application' },
    skipped: {
      'core/auto-registration.test.ts':
        'mocks `./update-device-push-token`, a unit of our port that upstream keeps in `utils/`; `scenarios/notifications` covers the registration',
      'core/tokens.test.ts':
        'mocks `./auto-registration`, a unit of our port that upstream folds into the token files; `scenarios/notifications` covers the tokens',
    },
  },
  'auth-session': {
    upstream: 'expo-auth-session',
    renames: {},
    siblings: {
      'expo-application': '@symbiote-native/application',
      'expo-crypto': '@symbiote-native/crypto',
      'expo-web-browser': '@symbiote-native/web-browser',
    },
    skipped: {
      'core/auth-request-controllers.test.ts':
        'tests the framework-free controllers of our port, which upstream builds inside its hooks; the hook scenarios cover them',
      'core/providers/provider-hook-setup.test.ts':
        'tests `resolveGoogleRequestSetup` and its Facebook twin, helpers of our port that upstream keeps inside its provider hooks',
      'core/providers/providers.test.ts':
        'imports `GoogleAuthRequest` and `FacebookAuthRequest`, which upstream declares without exporting them',
      'core/providers/google-exchange-controller.test.ts':
        'tests `createGoogleExchangeController`, a controller of our port that upstream builds inside its Google hook',
    },
  },
  sharing: {
    upstream: 'expo-sharing',
    renames: {},
    skipped: {
      'core/incoming-share-store.test.ts':
        'tests our own store, which upstream has inside `useIncomingShare`; `scenarios/sharing` covers the hook',
      ...Object.fromEntries(
        [
          'react/use-incoming-share.test.tsx',
          'vue/use-incoming-share.test.ts',
          'solid/use-incoming-share.test.tsx',
          'svelte/use-incoming-share.smoke.test.ts',
          'angular/inject-incoming-share.test.ts',
        ].map(file => [
          file,
          'mocks our own `core/sharing` and the store under the hook; `scenarios/sharing` covers it',
        ]),
      ),
    },
  },
  'image-manipulator': {
    upstream: 'expo-image-manipulator',
    renames: {},
    skipped: {
      'core/manipulator-context-controller.test.ts':
        'mocks our own controller, which upstream has inside `useImageManipulator`; `scenarios/image-manipulator` covers it',
      'svelte/use-image-manipulator.smoke.test.ts': INLINE_SVELTE_APP,
      ...Object.fromEntries(
        [
          'vue/use-image-manipulator.test.ts',
          'solid/use-image-manipulator.test.tsx',
          'angular/inject-image-manipulator.test.ts',
        ].map(file => [
          file,
          "passes the source as a ref, accessor or getter, and the copy takes upstream's plain value; `scenarios/image-manipulator` covers the hook",
        ]),
      ),
    },
  },
  'image-picker': {
    upstream: 'expo-image-picker',
    renames: {},
    skipped: Object.fromEntries(
      [
        'svelte/use-camera-permissions.smoke.test.ts',
        'svelte/use-media-library-permissions.smoke.test.ts',
      ].map(file => [file, INLINE_SVELTE_APP]),
    ),
  },
  // Upstream's current surface is our `next`, its `legacy` one is our `core`
  'media-library': {
    package: 'media-library',
    upstream: 'expo-media-library',
    entry: 'index.ts',
    surface: 'next',
    renames: {},
    skipped: {},
  },
  'media-library-legacy': {
    package: 'media-library',
    upstream: 'expo-media-library',
    entry: 'legacy/index.ts',
    renames: {},
    skipped: {},
  },
  calendar: {
    upstream: 'expo-calendar',
    renames: {},
    skipped: Object.fromEntries(
      CALENDAR_HOOK_TESTS.map(file => [
        file,
        twinUnitMock('calendar', 'calendar'),
      ]),
    ),
  },
  'calendar-legacy': {
    package: 'calendar',
    upstream: 'expo-calendar',
    entry: 'legacy/index.ts',
    surface: 'legacy',
    renames: {},
    skipped: Object.fromEntries(
      CALENDAR_HOOK_TESTS.map(file => [
        file,
        `tests the hooks of the current surface; \`scenarios/calendar-legacy\` covers the legacy ones`,
      ]),
    ),
  },
  location: {
    upstream: 'expo-location',
    renames: {},
    everyRun: { getCurrentWatchId: '_getCurrentWatchId' },
    skipped: Object.fromEntries(
      [
        'react/use-location-permissions.test.tsx',
        'vue/use-location-permissions.test.ts',
        'solid/use-location-permissions.test.tsx',
        'svelte/use-location-permissions.smoke.test.ts',
        'angular/services/location-permissions.service.test.ts',
      ].map(file => [file, twinUnitMock('location', 'location')]),
    ),
  },
  'screen-capture': {
    upstream: 'expo-screen-capture',
    renames: {
      solid: {
        createPermissions: 'usePermissions',
        createPreventScreenCapture: 'usePreventScreenCapture',
        createScreenshotListener: 'useScreenshotListener',
      },
    },
    skipped: Object.fromEntries(
      [
        'svelte/use-permissions.smoke.test.ts',
        'svelte/use-prevent-screen-capture.smoke.test.ts',
        'svelte/use-screenshot-listener.smoke.test.ts',
      ].map(file => [file, INLINE_SVELTE_APP]),
    ),
  },
  'tracking-transparency': {
    upstream: 'expo-tracking-transparency',
    renames: {},
    skipped: Object.fromEntries(
      [
        'react/use-tracking-permissions.test.tsx',
        'vue/use-tracking-permissions.test.ts',
        'solid/use-tracking-permissions.test.tsx',
        'svelte/use-tracking-permissions.smoke.test.ts',
        'angular/tracking-permissions.service.test.ts',
      ].map(file => [
        file,
        twinUnitMock('tracking-transparency', 'tracking-transparency'),
      ]),
    ),
  },
  'keep-awake': {
    upstream: 'expo-keep-awake',
    renames: { solid: { createKeepAwake: 'useKeepAwake' } },
    skipped: {},
  },
  'splash-screen': {
    upstream: 'react-native-bootsplash',
    renames: { solid: { createHideAnimation: 'useHideAnimation' } },
    skipped: Object.fromEntries(
      [
        'react/hooks/use-hide-animation/use-hide-animation.test.tsx',
        'vue/composables/use-hide-animation/use-hide-animation.test.ts',
        'solid/primitives/create-hide-animation.test.ts',
        'svelte/runes/use-hide-animation.test.ts',
        'angular/services/hide-animation.service/hide-animation.service.test.ts',
      ].map(file => [file, BOOTSPLASH_PACKAGE_MOCK]),
    ),
  },
};
