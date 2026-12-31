// The names a port writes into its code: what it imports from Vue, and the helpers it copies
export const VUE_RUNTIME = '@vue/runtime-core';

export const VUE_API = {
  shallowRef: 'shallowRef',
  computed: 'computed',
  computedRef: 'ComputedRef',
  defineComponent: 'defineComponent',
  h: 'h',
  component: 'Component',
  vnode: 'VNode',
  vnodeChild: 'VNodeChild',
  useSlots: 'useSlots',
  useAttrs: 'useAttrs',
  useTemplateRef: 'useTemplateRef',
  getCurrentInstance: 'getCurrentInstance',
  onBeforeUpdate: 'onBeforeUpdate',
  onMounted: 'onMounted',
} as const;
export type IVueApi = (typeof VUE_API)[keyof typeof VUE_API];
export const VUE_TYPE_APIS: ReadonlySet<IVueApi> = new Set([
  VUE_API.computedRef,
  VUE_API.component,
  VUE_API.vnode,
  VUE_API.vnodeChild,
]);

// Helpers a port copies next to itself, keyed by the name its code calls
export const PORT_RUNTIME = {
  viewProps: 'ViewProps',
  contextBridge: 'createContextBridge',
  effect: 'runEffect',
  mountHandle: 'mountHandle',
  hostRefProp: 'bindHostRefProp',
  forwardHostRefProp: 'forwardHostRefProp',
  nativeView: 'NativeView',
  drawerLayout: 'DrawerLayout',
  mergeProps: 'mergeProps',
  createState: 'createState',
  setter: 'createSetter',
  id: 'createId',
  portedElement: 'PortedElement',
  portedHeadless: 'PortedHeadless',
  portedChild: 'PortedChild',
  childElements: 'childElements',
  asChild: 'asChild',
  hostInstance: 'hostInstance',
  committedRef: 'committedRef',
  portedComponent: 'PortedComponent',
  keptElement: 'keptElement',
  textComponent: 'textComponent',
  keptComponent: 'KeptComponent',
  drawData: 'drawData',
  shownValue: 'shownValue',
  drawNode: 'DrawNode',
  pageSnippet: 'pageSnippet',
  children: 'Children',
  cloneElement: 'cloneElement',
  isValidElement: 'isValidElement',
} as const;
export type IPortRuntime = (typeof PORT_RUNTIME)[keyof typeof PORT_RUNTIME];
