// @symbiote-native/vue: a thin Vue 3 reconciler over @symbiote-native/engine. createRenderer maps
// each RendererOptions call onto the engine's mutation API; all Fabric clone-on-write
// lives in the engine, shared with every other adapter. App code names only @symbiote-native/vue.

// Side-effect import, FIRST and deliberately not a re-export: it installs the engine-side press
// machine that `<pressable>` needs. `export * from './register'` or a bare
// import sitting beside a re-export of the same specifier both go lazy under Metro's production
// `inlineRequires` and the registration silently never runs in a release build. See register.ts.

import './register';

// Volar reads `unref`, `GlobalComponents` and the rest off the ROOT import of `lib`, which is this
// package (`vueCompilerOptions.lib`), so the barrel re-exports all of `vue`
// Pointing `lib` here also routes `.vue` template tags to our `jsx-runtime.ts` and its prop types
export * from 'vue';

export { mount, unmount, setAppConfigurator } from './render';
export type { IAppConfigurator } from './render';
// Vue's `Teleport` moves host nodes within one surface, `to` must be a node this renderer mounted
// Another `mount()`ed surface is the job of `createTunnel`, see create-portal/index.ts
export { Teleport, type ITeleportTarget } from './create-portal';
export { createTunnel, type ITunnel } from './create-tunnel';
// Vue's own Transition/TransitionGroup are runtime-dom-only (CSS class toggling) and
// would otherwise come from the wildcard above as unusable DOM stubs. These fade over
// the engine's Animated graph instead. See create-transition/index.ts.
export {
  Transition,
  TransitionGroup,
  type ITransitionProps,
} from './create-transition';
// `View` and `Text` are TAGS — `<view>` and `<text>` — and there is nothing to import in their
// place. Both wrappers were `h(tag, normalizeVueAttrs(attrs))`, and both folds now run in the
// renderer: kebab->camel plus `id -> nativeID` in `patchProp`, RN's Text defaults in
// `createElement`'s `seedTextDefaults`. A renderer fold covers all four Vue paths to a node; a
// wrapper covered only the two that named it.
export type { IViewProps } from './components/view-props';
export type { ITextProps } from './components/text-props';
// Type-only, and the re-export is the POINT rather than the names: it is what makes the checker
// load `intrinsic-elements.ts`, whose `declare module 'vue'` is the tag alphabet vue-tsc reads.
// A declaration nothing imports applies inside this package only.
export type {
  ISymbioteIntrinsicTag,
  ISymbioteHostAttributes,
} from './intrinsic-elements';
export type {
  IAccessibilityProps,
  IAriaProps,
  IAccessibilityRole,
  IRole,
  IAccessibilityStateValue,
  IAccessibilityValue,
  IAccessibilityActionInfo,
  IResponderProps,
} from '@symbiote-native/components';
// IHostInstance is the raw engine node (Vue host refs fall through to it; imperative methods
// live on each component's expose() handle).
export { findNodeHandle, hostInstance } from './host-instance';
export type { IHostInstance } from './host-instance';
export { flushScheduledCommits } from '@symbiote-native/engine';
// `Image` is a TAG — `<image>`. What survives the name is the STATICS namespace, and it lives in
// `modules/` beside Alert/Share because it carries no view; the prop type stays, for a component
// forwarding a bag.
export { Image } from './modules/image';
export { setImageSourceResolver } from '@symbiote-native/components';
export type { IImageProps } from './components/image-props';
export type {
  IImageSource,
  IImageSourceProp,
  IResizeMode,
  IImageSize,
  IImageCacheStatus,
} from '@symbiote-native/components';
// `ActivityIndicator` is a TAG — `<activity-indicator>` — and there is nothing to import in its
// place. RN's ActivityIndicator has no statics, so the name exports nothing at all now; the prop
// type stays, for a component forwarding a bag.
export type { IActivityIndicatorProps } from './components/activity-indicator-props';
// `Switch` is a TAG — `<switch>` — and there is nothing to import in its place. The
// `lastNativeReport` mirror, the snap-back command and the platform track-color mapping all live on
// the engine node (`registerSwitchBehavior`). `v-model` still works: on an element it compiles to a
// runtime directive, and `vModelText` in `./runtime-helpers` is ours.
export type {
  ISwitchProps,
  ISwitchTrackColor,
  ISwitchChangeEvent,
} from './components/switch/switch-props';
// `ScrollView` is a TAG — `<scroll-view>`, and `horizontal` is the SEPARATE tag
// `<horizontal-scroll-view>` because Android scrolls the two axes with different ViewManagers.
// The engine builds the content node, routes `contentContainerStyle` onto it, places a
// `<refresh-control>` CHILD per platform, and pins `<sticky-header>` children. The imperative
// scroll API needs nothing from this barrel: a `ref` hands back the engine node, and
// `scrollTo` / `scrollToEnd` / `flashScrollIndicators` are methods ON it.
export type {
  IScrollViewProps,
  IScrollViewWrapperProps,
  IScrollViewHandle,
} from './components/scroll-view/scroll-view-props';
// `Pressable` is the tag `<pressable>`, the press machine runs on the engine node
// No slot props: press state never reaches Vue reactivity, mirror `@press-in`/`@press-out` in a ref
export type {
  IPressableProps,
  IPressState,
  IPressableAndroidRippleConfig,
} from './components/pressable-props';
// `TouchableOpacity` / `TouchableHighlight` are TAGS — `<touchable-opacity>` /
// `<touchable-highlight>` — and there is nothing to import in their place. RN builds ONE node for
// each (an Animated.View for Opacity; TouchableHighlight clones its extra style onto a child a tag
// has no render to reach, so both halves fold onto the one node instead); the press machine, the
// opacity fade and the underlay show/hide machine all run on the engine node
// (`core/components/src/behaviors/touchable-{opacity,highlight}.ts`), wired by `./register`.
export type {
  ITouchableOpacityProps,
  ITouchableHighlightProps,
} from './components/touchable-props';
// `TouchableWithoutFeedback` is a TAG — `<touchable-without-feedback>` — and RN gives it no statics,
// so like `Button` the name exports nothing now; only the prop type stays, for a component
// forwarding a bag.
export type { ITouchableWithoutFeedbackProps } from './components/touchable-without-feedback-props';
// `TouchableNativeFeedback` is now RN's STATIC NAMESPACE, not a component: the element is the tag
// `<touchable-native-feedback>`, which commits no node of its own and clones onto its single child.
// `TouchableNativeFeedback.Ripple(…)` / `.SelectableBackground(…)` are unchanged.
export { TouchableNativeFeedback } from '@symbiote-native/components';
export type {
  INativeFeedbackBackground,
  IThemeAttrBackground,
  IRippleBackground,
} from '@symbiote-native/components';
export type { ITouchableNativeFeedbackProps } from './components/touchable-native-feedback-props';
// `Button` is a TAG — `<button>` — and there is nothing to import in its place. RN's Button has no
// statics (unlike `TouchableNativeFeedback` next to it), so the name exports nothing at all now;
// the prop type stays, for a component forwarding a bag.
export type { IButtonProps } from './components/button-props';
export type { ICheckboxProps } from './components/checkbox-props';
// `TextInput` is a TAG — `<text-input>`, and `multiline` picks `text-input-multiline` underneath —
// so there is nothing to import in its place. The controlled handshake, the focus mirror and
// `autoFocus` live on the engine node now; the imperative API comes from `buildTextInputHandle`,
// imported from `@symbiote-native/components` over the node a template `ref` hands back, not
// re-exported here — four adapters reach it that way and `tests/adapter-barrel-parity.test.ts`
// compares the sets.
export type { ITextInputProps } from './components/text-input/text-input-props';
export type {
  ITextInputHandle,
  ITextInputChangeEvent,
} from '@symbiote-native/components';
export { VirtualizedList } from './components/virtualized-list';
export { useVirtualizedListScope } from './components/virtualized-list/nested-scope';
export type { IListScope } from '@symbiote-native/components';
export type {
  IVirtualizedListProps,
  IVirtualizedListSlots,
  IVirtualizedListEmits,
  IVirtualizedListHandle,
  ISeparators,
  ISeparatorProps,
  IViewToken,
  IViewableItemsChangedInfo,
  IViewabilityConfig,
  IViewabilityConfigCallbackPair,
  ICellLayout,
} from './components/virtualized-list';
export { FlatList } from './components/flat-list';
export type {
  IFlatListProps,
  IFlatListSlots,
  IFlatListEmits,
  IFlatListHandle,
} from './components/flat-list';
export { VirtualizedSectionList } from './components/virtualized-section-list';
export type {
  IVirtualizedSectionListProps,
  IVirtualizedSectionListSlots,
  IVirtualizedSectionListEmits,
  IVirtualizedSectionListHandle,
} from './components/virtualized-section-list';
export { SectionList } from './components/section-list';
export type {
  ISection,
  ISectionListProps,
  ISectionListSlots,
  ISectionListEmits,
  ISectionListHandle,
} from './components/section-list';
// `SafeAreaView` is a TAG — `<safe-area-view>` — and there is nothing to import in its place: the
// wrapper only normalized attrs and folded aria, and both now run below every path.
export type { ISafeAreaViewProps } from './components/safe-area-view-props';
export type { ILayoutConformanceProps } from './components/layout-conformance-props';
export type { ILayoutConformanceMode } from '@symbiote-native/components';
// `RefreshControl` is a TAG — `<refresh-control>` — carrying its own engine behavior
// (`registerRefreshControlBehavior`, the controlled-spinner handshake). `@refresh` reaches native
// as an ordinary `onRefresh` prop, so the wrapper's `refresh` emit had nothing left to add.
export type { IRefreshControlProps } from './components/refresh-control-props';
export { descriptorToVue } from './descriptor-to-vue';
// Exported so an external wrapper package (e.g. @symbiote-native/slider/vue over a third-party
// native view) can fold its incoming attrs/v-model through the SAME transform rather than
// reimplementing it.
export { normalizeVueAttrs } from './utils/normalize-attrs';
export { resolveModelValue, emitModelUpdate } from './utils/model-binding';
export { createSymbioteRenderer } from './renderer';
export { Animated, createAnimatedComponent } from './modules/animated';

// `ImageBackground` is a TAG — `<image-background>` — and there is nothing to import in its place.
// The prop type stays, for a component forwarding a bag.
export type { IImageBackgroundProps } from './components/image-background-props';
// `InputAccessoryView` is a TAG — `<input-accessory-view>` — and there is nothing to import in its
// place. Its whole body was the fold `registerInputAccessoryViewBehavior` now runs on the tag.
export type { IInputAccessoryViewProps } from './components/input-accessory-view-props';
export { Modal } from './components/modal';
export type {
  IModalProps,
  IModalEmits,
  IModalAnimationType,
  IModalPresentationStyle,
  IModalOrientation,
  IModalOrientationChangeEvent,
} from './components/modal';
export { KeyboardAvoidingView } from './components/keyboard-avoiding-view';
export type {
  IKeyboardAvoidingBehavior,
  IKeyboardAvoidingViewProps,
  IKeyboardAvoidingViewEmits,
} from './components/keyboard-avoiding-view';
export { StatusBar } from './modules/status-bar';
export type { IStatusBarProps, IStatusBarStyle } from './modules/status-bar';
// RN's app entry point over `mount`. setHostRegistrar wires RN's own registrar so the native
// Fabric host finds our runnable by app key.
export {
  AppRegistry,
  HeadlessJsTaskError,
  setHostRegistrar,
} from './modules/app-registry';
export type {
  IComponentProvider,
  IAppConfig,
  IAppParameters,
  IRunnable,
  IHostRegistrar,
  IWrapperComponentProvider,
  IRegistry,
  IHeadlessTask,
  ITaskProvider,
  ITaskCanceller,
  ITaskCancelProvider,
} from './modules/app-registry';
// Vue composables over the core device-state modules.
export { useColorScheme } from './composables/use-color-scheme';
export {
  useAnimatedColor,
  useAnimatedValue,
  useAnimatedValueXY,
} from './composables/use-animated-value';
export { useWindowDimensions } from './composables/use-window-dimensions';
export { useRootTag } from './composables/use-root-tag';
export { createPermissionHook } from './composables/create-permission-hook';
export { createResourceHook } from './composables/create-resource-hook';
export { defineNativeViewComponent } from './composables/define-native-view-component';
export { createEventValueHook } from './composables/create-event-value-hook';
export { useEvent, useEventListener } from './composables/use-event';

// Imperative runtime modules: the SAME module both adapters share, re-exported from @symbiote-native/engine.
export {
  Alert,
  Share,
  ActionSheetIOS,
  Linking,
  Vibration,
  ToastAndroid,
  Settings,
  I18nManager,
  Dimensions,
  Appearance,
  matchMedia,
  MediaQueryList,
  MediaQueryListEvent,
  setVariable,
  getComputedVariable,
  registerProperty,
  AppState,
  Keyboard,
  KEYBOARD_EVENT,
  TextInputState,
  BackHandler,
  PermissionsAndroid,
  PERMISSIONS,
  RESULTS,
  AccessibilityInfo,
  LayoutAnimation,
} from '@symbiote-native/engine';
export type {
  IAlertType,
  IAlertButtonStyle,
  IAlertButton,
  IAlertButtons,
  IAlertOptions,
  IShareContent,
  IShareOptions,
  IShareAction,
  IActionSheetIOSOptions,
  IShareActionSheetIOSOptions,
  IShareActionSheetError,
  IUrlEvent,
  II18nManagerConstants,
  IDisplayMetrics,
  IDisplayMetricsAndroid,
  IDimensionsPayload,
  IDimensionsSet,
  IDimensionsKey,
  IDimensionsChangeListener,
  IDimensionsStatic,
  IColorSchemeName,
  IColorSchemePreference,
  IAppStateStatus,
  IAppStateEvent,
  IKeyboardEventName,
  IKeyboardEvent,
  IKeyboardMetrics,
  IBackPressEventName,
  IBackPressHandler,
  IPermission,
  IPermissionStatus,
  IRationale,
  IAccessibilityChangeEvent,
  IAccessibilityChangeEventName,
  IAccessibilityChangeEventHandler,
  IAccessibilityAnnouncementFinishedEvent,
  IAnnounceForAccessibilityOptions,
  IAccessibilityEventType,
  ILayoutAnimationType,
  ILayoutAnimationProperty,
  ILayoutAnimationConfig,
  ILayoutAnimationAnim,
} from '@symbiote-native/engine';

// Re-export the framework-agnostic engine surface (pure utilities + diagnostics).
export {
  Platform,
  StyleSheet,
  processColor,
  setColorProcessor,
  dlog,
  isDebug,
} from '@symbiote-native/engine';
export type {
  INativeSyntheticEvent,
  ISymbioteEvent,
  ISymbioteNode,
  IRootTag,
} from '@symbiote-native/engine';
// Style + Platform value types and the native-view-config seam: pure / seam-backed, so
// they live in the engine and both adapters re-export them (parity with the React adapter).
export type {
  IStyleProp,
  IViewStyle,
  ITextStyle,
  IFlexAlign,
  IFlexJustify,
  IPlatformStatic,
  IPlatformOSType,
  IPlatformConstantsIOS,
  IPlatformConstantsAndroid,
  IPlatformSelectSpec,
} from '@symbiote-native/engine';
// Wired once by the app entry on a real host (like setColorProcessor): hands the engine
// RN's ViewConfig registry so third-party Fabric views auto-derive their metadata
export { setNativeViewConfigSource } from '@symbiote-native/engine';
export type {
  INativeViewConfig,
  INativeViewConfigSource,
} from '@symbiote-native/engine';
// Component-detail types carrying no framework element or ref, so they are defined once in
// @symbiote-native/components and every adapter re-exports the SAME type.
export type {
  IEnterKeyHint,
  IInputMode,
  ISubmitBehavior,
  ITextInputSelection,
  IImageStatics,
} from '@symbiote-native/components';
// Pure utilities that moved to the engine (single source, both adapters re-export):
// PixelRatio + PanResponder, plus the color builders and the interaction scheduler.
export {
  PixelRatio,
  PanResponder,
  PlatformColor,
  DynamicColorIOS,
  InteractionManager,
} from '@symbiote-native/engine';
export type { IPixelRatioStatic } from '@symbiote-native/engine';
export type {
  IPanResponderGestureState,
  IPanResponderCallbacks,
  IGestureResponderHandlers,
  IPanResponderInstance,
} from '@symbiote-native/engine';
export type {
  IColorValue,
  IProcessedColorValue,
  IOpaqueColorValue,
  IDynamicColorIOSTuple,
} from '@symbiote-native/engine';
export type {
  IInteractionEvent,
  ISimpleTask,
  IPromiseTask,
  ITask,
  IHandle,
} from '@symbiote-native/engine';

// The device event bus and the easing curves, shared verbatim from the engine
export {
  DeviceEventEmitter,
  Easing,
  EventEmitter,
  NativeAppEventEmitter,
  NativeEventEmitter,
} from '@symbiote-native/engine';
export type {
  IEasing,
  IEasingFunction,
  IEmitterSubscription,
  IEventEmitter,
  IEventEmitterModule,
  IEventSubscription,
  INativeEventListener,
} from '@symbiote-native/engine';

// RN's dev and native-module utilities, shared verbatim from the engine. The ones RN owns forward
// to its own module, which `registerApp` hands over
export {
  codegenNativeCommands,
  codegenNativeComponent,
  DevMenu,
  DevSettings,
  LogBox,
  NativeComponentRegistry,
  NativeModules,
  Networking,
  PushNotificationIOS,
  ReactNativeVersion,
  registerCallableModule,
  requireNativeComponent,
  Systrace,
  Touchable,
  TurboModuleRegistry,
  UIManager,
  UTFSequence,
} from '@symbiote-native/engine';
export type { IDevSettings } from '@symbiote-native/engine';
