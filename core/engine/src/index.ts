// @symbiote-native/engine: the retained shadow-tree + clone-on-write commit engine. Every framework
// adapter drives this tiny mutation API; all Fabric-specific logic (tag allocation, view-name
// resolution, clone-on-write, event normalization) lives behind it, in one place.

export {
  createElement,
  createRawText,
  createAnchor,
  // The component name of a node the commit walk skips and whose children flatten into its
  // parent. Exported so a primitive rendering no view of its own (TouchableNativeFeedback) can be
  // born with it directly, rather than converted after the fact.
  ANCHOR_COMPONENT,
  isAnchor,
  createVoid,
  // The component name of a node whose entire subtree the commit walk drops — unlike
  // ANCHOR_COMPONENT, which hoists children in its place, a void node contributes neither itself
  // nor them. For a primitive whose whole component renders nothing on this platform.
  VOID_COMPONENT,
  appendChild,
  insertBefore,
  removeChild,
  setProp,
  setEventListener,
  routeProp,
  censusRetainedTree,
  getExplicitStyle,
  // Exported for the one adapter that builds style objects instead of receiving them, `styleMap`
  // hands Angular keys, so its renderer allocates a fresh object per node and must recognise one
  // it published
  isSameShallowStyle,
  getPublishedStyle,
  setNodeHidden,
  setNodeComponent,
  setNodePressed,
  setNodeUnderlayShown,
  setText,
  isSymbioteNode,
  isSymbioteEvent,
  RAW_TEXT_COMPONENT,
  TEXT_COMPONENT,
  debugNodeId,
  takePropKeyTally,
} from './node';
// Host access — the DOM read half Fabric does not ship. Adapters route their seam's
// parentNode/nextSibling/firstChild through these instead of reading a node's fields, which is
// what keeps the retained tree's shape ours to change (symbiote-fabric-cxx-surface §9).
export {
  parentOf,
  childrenOf,
  firstChildOf,
  nextSiblingOf,
  isInSurface,
  isTextContainer,
  isRawTextNode,
  componentOf,
  textOf,
  propOf,
  propsOf,
  // A TEST read, exported off the package root because the itest fixtures reach it that way — the
  // real payload builder lives in C++ and this is the only complete view of what it produced.
  committedPayloadOf,
} from './host-access';
// For a HOST BEHAVIOR that owns an animated style layer on its own node — TouchableOpacity's press
// fade, which RN drives from an `Animated.View` the tag replaces.
export { setAnimatedBehaviorStyle } from './animated/host-binding';
export { isEventFor } from './view-config';
export { registerComponent, setNativeViewConfigSource } from './registry';
// Real cross-package consumer: core/components' KeyboardAvoidingView render narrows
// raw native payloads with this same guard, so it needs it off the package root.
export { isBoolean, isNumber, isRecord, isString } from './type-guards';
// InteractionManager: pure JS (timers + emitter), framework-agnostic, so it lives
// here; every adapter re-exports it.
export { Events as InteractionManagerEvents } from './interaction-manager';
export type {
  IInteractionEvent,
  ISimpleTask,
  IPromiseTask,
  ITask,
  IHandle,
  ICancellable,
} from './interaction-manager';
// PanResponder: pure JS gesture recognition over the View responder props,
// framework-agnostic, so it lives here; every adapter re-exports it.
export { default as PanResponder } from './pan-responder';
export type {
  IPanResponderGestureState,
  IPanResponderCallbacks,
  IGestureResponderHandlers,
  IPanResponderInstance,
} from './pan-responder';
export type {
  IComponentRegistration,
  INativeEventBinding,
  INativeViewConfig,
  INativeViewConfigSource,
  IPropProcessor,
} from './registry';
export type {
  ISymbioteNode,
  ISymbioteEvent,
  INativeSyntheticEvent,
  IListener,
} from './node';

export {
  SymbioteSurface,
  createSurface,
  flushScheduledCommits,
} from './surface';
export { setEventDispatcher } from './dispatch';
// `setColorProcessor` / `processColor` were only RE-exported by the old `commit.ts`; they point at
// their real home now.
export { setColorProcessor, processColor } from './platform-color';
export {
  dispatchViewCommand,
  sendAccessibilityEvent,
  setNativeProps,
  getNativeTag,
  getNativeNode,
  getShadowNodeWrapper,
  getFamilyGeneration,
  whenCommitted,
  measure,
  measureInWindow,
  measureLayout,
  getBoundingClientRect,
  disposeRoot,
  requestCommitFor,
} from './imperative';
export { codegenNativeCommands } from './native-commands';
export { setScrollResponderImpl } from './scroll-responder';
export type { IScrollResponderImpl, IZoomRect } from './scroll-responder';
export type { IDomRect } from './tree-host';
// The tree host: the seam a runtime installs to answer about the tree JS does not hold. `setTreeHost`
// is what `installFabric()` (@symbiote-native/test-utils) calls with the TypeScript applier.
export {
  setTreeHost,
  treeHost,
  registerBeforeFlush,
  readCommitProfile,
  readSurfaceTelemetry,
  setNativeDebug,
  takeNativeDebugLog,
} from './tree-host';
export type { ISurfaceTelemetry } from './tree-host';
// The native host, exported for the same audience as `setTreeHost` — a HOST author, not an app.
// `installNativeTreeHost` is not on any app path: `getSlot()` already calls it, and it is here so a
// bring-up probe can install one explicitly against a hand-built set of bindings.
export { nativeTreeHost, installNativeTreeHost } from './native-tree-host';
// ITreeHost is exported to be READ, not implemented outside this repo: it's the engine's own seam,
// and the hosts that satisfy it ship here. Versioned as internal — a new required member lands in
// a MINOR, so anything implementing it by hand breaks on a minor bump.
export type {
  ITreeHost,
  ITreeCensus,
  ICommittedRecord,
  ICommitProfile,
} from './tree-host';
// The opcodes and the recorder are deliberately NOT here: they're the wire contract between this
// package and whatever implements the tree, audience a host author, not an app. They live on the
// mutation-buffer subpath instead, since a name on this barrel is public API on all five adapters.

// A commit reaching `completeRoot` is the one seam that means the same under every adapter
// React commits synchronously, Vue/Svelte/Angular on a microtask, so after-render hooks fire at
// different points
export {
  registerPostCommit,
  registerPreCommit,
  unregisterPostCommit,
  unregisterPreCommit,
} from './post-commit';
// The aria/role -> accessibility* fold. Lives here rather than in a component wrapper because a tag
// has none: `fabricProps` runs it on the way to the payload, so every path gets it.
// `core/components`' typed `resolveAccessibilityProps` delegates to this one.
export { ARIA_ALIAS_KEYS, foldAriaProps } from './accessibility-props';
// The payload builder, exported for the HOST rather than for an app: the engine holds no tree, so
// whoever built the bag calls this on the way to `createNode`. Headlessly that is the TypeScript
// applier; on device it will be the C++ one, which does not have it yet.
export { fabricProps } from './fabric-props';
// The public instance every host node already is (React's getPublicInstance, the Vue renderer's
// createElement): the imperative measure/setNativeProps/focus API, on the shared node prototype.
// toPublicInstance is the identity that names the seam — see ./host-instance.
export { hostInstance, toPublicInstance } from './host-instance';
export type { IHostInstance } from './host-instance';
export {
  PlatformColor,
  DynamicColorIOS,
  isOpaqueColorValue,
  isProcessableColor,
} from './platform-color';
export type {
  IColorValue,
  IProcessedColorValue,
  IOpaqueColorValue,
  IDynamicColorIOSTuple,
} from './platform-color';
// CSS-style processors (boxShadow/filter): RN parses these in JS before native because
// enableNativeCSSParsing() defaults to false. Exported so an adapter / test can reuse them.
export { processBoxShadow } from './process-box-shadow';
export type { IParsedBoxShadow } from './process-box-shadow';
export { processFilter } from './process-filter';
export type { IParsedFilter, IParsedDropShadow } from './process-filter';
export { processTransformOrigin } from './process-transform-origin';
export { processTransform } from './process-transform';
export { processAspectRatio } from './process-aspect-ratio';
export { processFontVariant } from './process-font-variant';
export { processBackgroundImage } from './process-background-image';
export type { IParsedBackgroundImage } from './process-background-image';
export { flattenStyle } from './style';
// The typed style surface: agnostic types, re-exported by every adapter (it used to
// live in @symbiote-native/react; moved here so @symbiote-native/components can type render fns).
export type {
  IViewStyle,
  ITextStyle,
  IStyleProp,
  IStyleClaims,
  IDimensionValue,
  IFlexAlign,
  IFlexJustify,
  ITransformProp,
  IBoxShadowValue,
  IDropShadowValue,
  IFilterFunction,
  IColorStopValue,
  ILinearGradientValue,
  IRadialGradientValue,
  IRadialGradientPosition,
  IRadialGradientShape,
  IRadialGradientSize,
  IBackgroundImageValue,
  IBlendMode,
} from './styles';
export { StyleSheet, computeHairlineWidth } from './style-sheet';
export {
  registerRootVariables,
  resolveClassName,
  styleOfProps,
  isClassNameValue,
} from './style-registry';
export {
  registerRules,
  clearGlobalStyles,
  keyframesNamed,
} from './keyframes-registry';
export type {
  IClassNameValue,
  IRootVariable,
  IStyleRule,
} from './style-registry';
export { renameClassTokens } from './style-registry/scope';
export type {
  IClassNameRenames,
  IClassToggleMap,
  IScopableClassValue,
} from './style-registry/scope';
export { EventEmitter } from './event-emitter';
export type { IEmitterSubscription, IEventEmitter } from './event-emitter';
export { Platform } from './platform';
export { isDevBuild } from './platform/shared';
export type {
  IPlatformStatic,
  IPlatformOSType,
  IPlatformSelectSpec,
} from './platform';
// The per-platform constants types come from their own files, not the host-selected ./platform:
// on an Android Metro build ./platform IS platform.android.ts, which has no PlatformConstantsIOS.
// Type-only (erased at runtime), so naming the explicit file pulls no cross-platform runtime code.
export type { IPlatformConstantsIOS } from './platform/index.ios';
export type { IPlatformConstantsAndroid } from './platform/index.android';
export { dlog, isDebug } from './debug';
export { ReactNativeVersion } from './react-native-version';
export { UTFSequence } from './utf-sequence';
export {
  ActionSheetIOS,
  Alert,
  Appearance,
  AppState,
  BackHandler,
  codegenNativeComponent,
  Dimensions,
  DevMenu,
  DevSettings,
  I18nManager,
  InteractionManager,
  LayoutAnimation,
  Linking,
  loadPressability,
  LogBox,
  NativeComponentRegistry,
  NativeModules,
  Networking,
  PermissionsAndroid,
  PixelRatio,
  PushNotificationIOS,
  registerCallableModule,
  requireNativeComponent,
  Settings,
  Share,
  setPressabilityLoader,
  setReactNativeHost,
  Systrace,
  ToastAndroid,
  Touchable,
  UIManager,
  Vibration,
} from './react-native-host';
export type {
  IPressability,
  IPressabilityClass,
  IPressabilityHandlers,
} from './react-native-host';
export type { IDevSettings } from './dev-settings';
export { reportUncaughtError } from './report-error';
export type { IUncaughtErrorInfo } from './report-error';

export {
  getNativeModule,
  getEnforcingNativeModule,
  TurboModuleRegistry,
} from './native-modules';
export {
  DeviceEventEmitter,
  NativeAppEventEmitter,
  NativeEventEmitter,
} from './native-events';
export type { IEventValueSource } from './event-value-source';
export { bindEventListener } from './event-listener-binding';
export type {
  IEmitterListener,
  IEventEmitterOf,
  IEventName,
  IEventPayload,
  IEventsMap,
} from './event-listener-binding';
export type {
  IEventSubscription,
  IEventEmitterModule,
  INativeEventListener,
} from './native-events';

export {
  AnimatedNode,
  AnimatedWithChildren,
  AnimatedValue,
  AnimatedValueXY,
  AnimatedColor,
  AnimatedInterpolation,
  AnimatedAddition,
  AnimatedSubtraction,
  AnimatedMultiplication,
  AnimatedDivision,
  AnimatedModulo,
  AnimatedDiffClamp,
  AnimatedEvent,
  add,
  subtract,
  multiply,
  divide,
  modulo,
  diffClamp,
  event,
  forkEvent,
  unforkEvent,
  attachNativeEvent,
  attachNativeEventHandler,
  flushValue,
  Easing,
  createNumericInterpolation,
  checkValidRanges,
  TimingAnimation,
  SpringAnimation,
  DecayAnimation,
  AnimatedTracking,
  timing,
  spring,
  decay,
  parallel,
  sequence,
  stagger,
  loop,
  delay,
  nativeAnimated,
  isNativeAnimatedAvailable,
  AnimatedProps,
  createAnimatedLeafLifecycle,
  AnimatedStyle,
  AnimatedTransform,
  AnimatedMock,
  AnimatedDrivers,
  createAnimatedColor,
  createAnimatedValue,
  createAnimatedValueXY,
  reduceProps,
  isAnimatedNode,
  readPassthroughStyle,
  resolveHostNode,
} from './animated';
export type {
  IAnimatedLeafLifecycle,
  IAnimatedValueConfig,
  IValueXY,
  IRgbaValue,
  IColorInput,
  IEventConfig,
  IEventListener,
  IAnimatedEventHandler,
  INativeEventAttachment,
  IValueListener,
  IEasing,
  IEasingFunction,
  IInterpolationConfig,
  IExtrapolateType,
  IAnimation,
  IEndCallback,
  IEndResult,
  ICompositeAnimation,
  ITimingConfig,
  ISpringConfig,
  IDecayConfig,
  IVectorTimingConfig,
  IVectorSpringConfig,
  IVectorDecayConfig,
  IVectorNumbers,
  IVectorTarget,
  IVectorValue,
  IParallelConfig,
  ILoopAnimationConfig,
  INativeNodeConfig,
  INativeAnimationConfig,
  INativeEventMapping,
  IPlatformConfig,
} from './animated';

export { getSlot } from './fabric';
// Test seam, not app API: forget the bound slot so a
// fixture can install a different host and be believed. Exported now that the harness lives in
// another package (`@symbiote-native/test-utils`) and can no longer reach `./fabric` directly.
export { resetSlot } from './fabric';
export type {
  IFabricSlot,
  IFabricNode,
  IFabricChildSet,
  IFabricProps,
  IFabricEventHandler,
  IRootTag,
  IMeasureOnSuccess,
  IMeasureInWindowOnSuccess,
  IMeasureLayoutOnSuccess,
} from './fabric';

// Imperative runtime modules: framework-agnostic native-bridge consumers (no visual, no
// lifecycle), so every adapter re-exports the same module. The native module a JS API talks to is
// chosen per platform and can only be confirmed on a real device or simulator, not headless.
export type {
  IAlertType,
  IAlertButtonStyle,
  IAlertButton,
  IAlertButtons,
  IAlertOptions,
} from './alert';
export type { IShareContent, IShareOptions, IShareAction } from './share';
// Image statics (getSize/prefetch/queryCache/...): a stateful, native-bridge-touching module with
// no view of its own, same shape as Alert/Share. The source-resolution seam it shares with
// @symbiote-native/components' renderImage lives alongside it in image-source-resolver.
export { imageStatics } from './image-loader';
export type {
  IImageStatics,
  IImageSize,
  IImageCacheStatus,
  IImageResolvedAssetSource,
} from './image-loader';
export {
  setImageSourceResolver,
  resolveImageSource,
  requireImageAsset,
} from './image-source-resolver';
export type { IImageSource, IImageSourceProp } from './image-source-resolver';
export {
  setAssetSourceResolver,
  resolveAssetSource,
} from './asset-source-resolver';
export type {
  IActionSheetIOSOptions,
  IShareActionSheetIOSOptions,
  IShareActionSheetError,
} from './action-sheet-ios';
export type { IUrlEvent } from './linking';
export { SoundManager } from './sound-manager';
export type { II18nManagerConstants } from './i18n-manager';

// Device-state / event modules (Dimensions, Appearance, AppState, Keyboard, …).
export type {
  IDisplayMetrics,
  IDisplayMetricsAndroid,
  IDimensionsPayload,
  IDimensionsSet,
  IDimensionsKey,
  IDimensionsChangeListener,
  IDimensionsStatic,
} from './dimensions';
export type { IPixelRatioStatic } from './pixel-ratio';
export type { IColorSchemeName, IColorSchemePreference } from './appearance';
// `matchMedia` answers from the same environment as the `@media` rules of a class
export { matchMedia, MediaQueryList, MediaQueryListEvent } from './match-media';
// A custom property on one surface, the web's `documentElement.style.setProperty`
export { getComputedVariable, setVariable } from './surface-variables';
export {
  clearRegisteredProperties,
  registerProperties,
  registerProperty,
  type ICompiledProperty,
  type IPropertyDescriptor,
} from './registered-properties';
export type { IAppStateStatus, IAppStateEvent } from './app-state';
// AppRegistry core: registry bookkeeping + host-registrar bridge + headless tasks, shared by
// every adapter. Each adapter calls createAppRegistry with its own runnableFor (the one
// framework-specific seam — how to build a runnable from a component provider).
export { createAppRegistry, HeadlessJsTaskError } from './app-registry';
export type {
  IAppConfig,
  IAppRegistry,
  ICreateAppRegistryResult,
  IAppParameters,
  IRunnable,
  IHostRegistrar,
  IRegistry,
  IHeadlessTask,
  ITaskProvider,
  ITaskCanceller,
  ITaskCancelProvider,
} from './app-registry';
export { Keyboard, KEYBOARD_EVENT } from './keyboard';
export type {
  IKeyboardEventName,
  IKeyboardEvent,
  IKeyboardMetrics,
} from './keyboard';
export {
  currentlyFocusedInput,
  setInputFocused,
  setInputBlurred,
  blurTextInput,
  focusTextInput,
  TextInputState,
} from './text-input-state';
export { coerceLayoutAnimationType } from './layout-animation';
export type {
  ILayoutAnimationType,
  ILayoutAnimationProperty,
  ILayoutAnimationConfig,
  ILayoutAnimationAnim,
  ILayoutAnimationTypes,
  ILayoutAnimationProperties,
} from './layout-animation';
export type {
  IBackPressEventName,
  IBackPressHandler,
  IHardwareBackPressEvent,
} from './back-handler';
export { PERMISSIONS, RESULTS } from './permissions-android';
export type {
  IPermission,
  IPermissionStatus,
  IRationale,
} from './permissions-android';
export { AccessibilityInfo } from './accessibility-info';
export type {
  IAccessibilityChangeEvent,
  IAccessibilityChangeEventName,
  IAccessibilityChangeEventHandler,
  IAccessibilityAnnouncementFinishedEvent,
  IAnnounceForAccessibilityOptions,
  IAccessibilityInfoStatic,
  IAccessibilityEventType,
  IAccessibilityHandle,
} from './accessibility-info/shared';
// StatusBar: values from the platform-selected './status-bar', types from '-shared' (the
// .ios re-export would otherwise duplicate-export the type symbols).
export {
  createStatusBarEntry,
  statusBarImperative,
  statusBarCurrentHeight,
} from './status-bar';
export {
  STATUS_BAR_MANAGER,
  STATIC_HIDE_TRANSITION,
} from './status-bar/shared';
export type {
  IStatusBarProps,
  IStatusBarStyle,
  IStatusBarAnimation,
  IStatusBarImperative,
  IStatusBarEntryHandle,
  IStatusBarStackEntry,
} from './status-bar/shared';
export {
  registerHostBehavior,
  registerLazyHostBehavior,
  hasHostBehaviors,
  hostBehaviorFor,
  clearHostBehaviors,
  appListenerFor,
  addDerivedNode,
  SLOT_DERIVED_ALL,
} from './host-behavior';
// `IPayloadFold` rides along because a behavior that BUILDS a node owns what that node carries: a
// composed primitive assigns a fold to its own slot (`behaviors/scroll-view.ts`), and the owner's
// `foldPayload` field cannot type that.
export type { IClaimMode, IHostBehavior, IPayloadFold } from './host-behavior';
export { registerPropClaim } from './prop-claim';
export type { IPropClaim } from './prop-claim';
export { registerStyleClaim } from './style-claim';
export type {
  IFoundHandle,
  IOwnedStyle,
  IStyleClaim,
  IStyleHandleClaim,
  IVariantBase,
} from './style-claim';
export { registerStyleHandleClaim } from './style-handle';
export { settleNodeStyle } from './node-style';
export { bindToNode } from './node-binding';
// markPropsDirty is a behavior's only way to say "the fold reads state I just changed" — every
// other dirtying route goes through a prop write, and a derived-payload behavior has no prop to
// write. Pair it with requestCommitFor: dirtying is not publishing.
export { setBehaviorListener, markPropsDirty, setNodeDispatch } from './node';
// The only correct way to ask what would receive an event: a behavior may answer a name through
// one shared `IEventDispatch` rather than a closure in `node.listeners`
export { hasListenerFor, listenerFor } from './node';
export type { IEventDispatch } from './node';
export {
  createPermissionApi,
  resolveInitialPermission,
  fetchInitialPermission,
  splitWriteOnlyPermissionOptions,
} from './permission-hook-runtime';
export type { IWriteOnlyPermissionOptions } from './permission-hook-runtime';
export {
  expoViewManagerName,
  tryRegisterNativeView,
  warnIfViewNameIsDynamic,
} from './expo-native-view';
export {
  defineExpoNativeView,
  defineExpoNativeViews,
  type IExpoNativeView,
} from './expo-native-view-handle';
export {
  defineExpoViewMethods,
  type IExpoViewMethodCaller,
} from './expo-view-method';
export { createResourceController } from './resource-controller';
export { createJsonKeyedResourceController } from './json-keyed-resource-controller';
export type { IResourceController } from './resource-controller';
export type {
  IPermissionHookBehavior,
  IPermissionHookMethods,
  IPermissionHookOptions,
  IPermissionApi,
  IPermissionHookResult,
} from './permission-hook-runtime';
