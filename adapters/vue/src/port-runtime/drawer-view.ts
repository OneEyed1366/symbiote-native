import {
  defineComponent,
  getCurrentInstance,
  h,
  isVNode,
  onBeforeUnmount,
  onMounted,
  ref,
  useAttrs,
} from '@vue/runtime-core';
import type { Component, VNodeChild } from '@vue/runtime-core';
import { Platform, isSymbioteNode } from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { drawerCommands, drawerHostBag, drawerStyles } from '@symbiote-native/engine/port-runtime';

const ANDROID = 'android';
const DRAWER_TAG = 'AndroidDrawerLayout';
const ONLY_ANDROID = 'DrawerLayoutAndroid is only available on Android';
type IInstanceMethod =
  | 'blur'
  | 'focus'
  | 'measure'
  | 'measureInWindow'
  | 'measureLayout'
  | 'setNativeProps';

const INSTANCE_METHODS = [
  'blur',
  'focus',
  'measure',
  'measureInWindow',
  'measureLayout',
  'setNativeProps',
] as const satisfies readonly IInstanceMethod[];

type IHandle = Record<string, unknown>;

const rejectDrawerCall = (): never => {
  throw new Error(ONLY_ANDROID);
};

function drawerHandle(
  isAndroid: boolean,
  nodeOf: () => ISymbioteNode | null,
): IHandle {
  const handle: IHandle = {
    openDrawer: () => {
      if (!isAndroid) rejectDrawerCall();
      const node = nodeOf();
      if (node) drawerCommands(node).openDrawer();
    },
    closeDrawer: () => {
      if (!isAndroid) rejectDrawerCall();
      const node = nodeOf();
      if (node) drawerCommands(node).closeDrawer();
    },
  };
  for (const name of INSTANCE_METHODS) {
    handle[name] = isAndroid
      ? (...params: unknown[]) => {
          const node = nodeOf();
          return node ? Reflect.apply(node[name], node, params) : undefined;
        }
      : rejectDrawerCall;
  }
  return handle;
}

function writeOuterRef(raw: unknown, value: unknown): void {
  if (typeof raw === 'function') raw(value);
  else if (raw && typeof raw === 'object' && 'value' in raw)
    Reflect.set(raw, 'value', value);
  else if (raw && typeof raw === 'object' && 'current' in raw)
    Reflect.set(raw, 'current', value);
}

function omitBag(source: Record<string, unknown>): Record<string, unknown> {
  const { renderNavigationView: _nav, children: _children, ...rest } = source;
  return rest;
}

function outerRefValue(): unknown {
  const raw: unknown = getCurrentInstance()?.vnode.ref ?? null;
  return raw && typeof raw === 'object' && 'r' in raw
    ? Reflect.get(raw, 'r')
    : raw;
}

// Pulled out so the render callback below has one branch per platform
function renderAndroidDrawer(
  attrs: Record<string, unknown>,
  children: VNodeChild[],
  opened: { value: boolean },
  trackNativeNode: (value: unknown) => void,
) {
  const st = drawerStyles;
  const color =
    typeof attrs.statusBarBackgroundColor === 'string'
      ? attrs.statusBarBackgroundColor
      : undefined;
  const spacer =
    color === undefined
      ? []
      : [h('view', { style: [st.statusBar, { backgroundColor: color }] })];
  const bag = drawerHostBag(
    omitBag(attrs),
    next => {
      opened.value = next;
    },
    color,
  );
  const renderNav: unknown = attrs.renderNavigationView;
  const navigation =
    typeof renderNav === 'function'
      ? Reflect.apply(renderNav, undefined, [])
      : undefined;
  const overlay =
    color === undefined ? [] : [h('view', { style: st.drawerStatusBar })];
  return h(DRAWER_TAG, { ...bag, ref: trackNativeNode }, [
    h('view', { style: st.main, collapsable: false }, [...spacer, ...children]),
    h(
      'view',
      {
        style: [
          st.navigation,
          {
            width: attrs.drawerWidth,
            backgroundColor: attrs.drawerBackgroundColor ?? 'white',
          },
        ],
        pointerEvents: opened.value ? 'auto' : 'none',
        collapsable: false,
      },
      [navigation, ...overlay],
    ),
  ]);
}

export const DrawerLayout: Component = defineComponent({
  inheritAttrs: false,
  setup(_, { slots, expose }) {
    const attrs = useAttrs();
    const opened = ref(false);
    const isAndroid = Platform.OS === ANDROID;
    let node: ISymbioteNode | null = null;
    const handle = drawerHandle(isAndroid, () => node);
    expose(handle);

    onMounted(() => writeOuterRef(outerRefValue(), handle));
    onBeforeUnmount(() => writeOuterRef(outerRefValue(), null));

    const trackNativeNode = (value: unknown) => {
      node = isSymbioteNode(value) ? value : null;
    };

    return () => {
      const attrChild: unknown = attrs.children;
      const child: VNodeChild =
        attrChild === undefined ||
        attrChild === null ||
        typeof attrChild === 'string' ||
        typeof attrChild === 'number' ||
        typeof attrChild === 'boolean' ||
        isVNode(attrChild)
          ? attrChild
          : null;
      const fallbackChildren: VNodeChild[] =
        attrChild === undefined ? [] : [child];
      const children: VNodeChild[] = slots.default?.() ?? fallbackChildren;
      if (!isAndroid) {
        return h(
          'view',
          {
            ...omitBag(attrs),
            style: [drawerStyles.unimplementedView, attrs.style],
          },
          children,
        );
      }
      return renderAndroidDrawer(attrs, children, opened, trackNativeNode);
    };
  },
});

export default DrawerLayout;
