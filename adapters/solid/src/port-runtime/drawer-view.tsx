import { createMemo, createSignal, onCleanup, splitProps } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { Platform, type ISymbioteNode } from '@symbiote-native/engine';
import { StatusBar } from '../index';
import { drawerCommands, drawerHostBag, drawerStyles } from '@symbiote-native/engine/port-runtime';
import { NativeView } from './native-view';
import { DrawNode } from './draw-node';

const ANDROID = 'android';

type IDrawerProps = {
  children?: JSX.Element;
  renderNavigationView?: () => unknown;
  ref?: unknown;
  drawerWidth?: number;
  drawerBackgroundColor?: unknown;
  statusBarBackgroundColor?: unknown;
  style?: unknown;
  [name: string]: unknown;
};

const unavailable = (): never => {
  throw new Error('DrawerLayoutAndroid is only available on Android');
};

function fallbackHandle(node: ISymbioteNode): ISymbioteNode {
  return Object.assign(node, {
    openDrawer: unavailable,
    closeDrawer: unavailable,
    blur: unavailable,
    focus: unavailable,
    measure: unavailable,
    measureInWindow: unavailable,
    measureLayout: unavailable,
    setNativeProps: unavailable,
  });
}

export function DrawerLayout(props: IDrawerProps) {
  const isAndroid = Platform.OS === ANDROID;
  const [opened, setOpened] = createSignal(false);
  const [local, rest] = splitProps(props, [
    'children',
    'renderNavigationView',
    'ref',
    'statusBarBackgroundColor',
  ]);
  const deliver = (value: unknown) => {
    const ref = local.ref;
    if (typeof ref === 'function') Reflect.apply(ref, undefined, [value]);
    else if (typeof ref === 'object' && ref !== null && 'current' in ref)
      ref.current = value;
  };
  const attach = (node: ISymbioteNode) => {
    const handle = isAndroid
      ? Object.assign(node, drawerCommands(node))
      : fallbackHandle(node);
    deliver(handle);
  };
  onCleanup(() => deliver(null));

  if (!isAndroid) {
    return (
      <NativeView
        view="view"
        style={[drawerStyles.unimplementedView, props.style]}
        ref={attach}
      >
        {local.children}
      </NativeView>
    );
  }

  const statusColor = () => {
    const color = local.statusBarBackgroundColor;
    return typeof color === 'string' ? color : undefined;
  };
  const drawerBag = createMemo(() =>
    drawerHostBag(rest, setOpened, statusColor()),
  );
  const hasStatusBar = () => statusColor() != null;
  const navigation = () =>
    typeof local.renderNavigationView === 'function'
      ? local.renderNavigationView()
      : undefined;

  return (
    <NativeView view="AndroidDrawerLayout" {...drawerBag()} ref={attach}>
      <NativeView view="view" style={drawerStyles.main} collapsable={false}>
        {hasStatusBar() ? (
          <StatusBar translucent backgroundColor={statusColor()} />
        ) : null}
        {hasStatusBar() ? (
          <NativeView
            view="view"
            style={[drawerStyles.statusBar, { backgroundColor: statusColor() }]}
          />
        ) : null}
        {local.children}
      </NativeView>
      <NativeView
        view="view"
        style={[
          drawerStyles.navigation,
          {
            width: props.drawerWidth,
            backgroundColor: props.drawerBackgroundColor ?? 'white',
          },
        ]}
        pointerEvents={opened() ? 'auto' : 'none'}
        collapsable={false}
      >
        {DrawNode(() => navigation())}
        {hasStatusBar() ? (
          <NativeView view="view" style={drawerStyles.drawerStatusBar} />
        ) : null}
      </NativeView>
    </NativeView>
  );
}
