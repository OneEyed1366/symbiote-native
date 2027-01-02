import {
  dispatchViewCommand,
  Keyboard,
  statusBarCurrentHeight,
  type ISymbioteEvent,
  type ISymbioteNode,
} from '../index';

const barHeight = statusBarCurrentHeight();
const isDev = Reflect.get(globalThis, '__DEV__') !== false;
const DRAWER_STATES = ['Idle', 'Dragging', 'Settling'] as const;
const DISMISS_ON_DRAG = 'on-drag';
type IDrawerStateName = (typeof DRAWER_STATES)[number];

type IDrawerBagProps = {
  drawerBackgroundColor?: unknown;
  style?: unknown;
  keyboardDismissMode?: unknown;
  onDrawerOpen?: unknown;
  onDrawerClose?: unknown;
  onDrawerSlide?: unknown;
  onDrawerStateChanged?: unknown;
  [name: string]: unknown;
};

const callDrawer = (callback: unknown, ...args: unknown[]): void => {
  if (typeof callback === 'function') Reflect.apply(callback, undefined, args);
};

const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;

export const drawerStyles = {
  base: { flex: 1, elevation: 16 },
  main: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  navigation: { position: 'absolute', top: 0, bottom: 0 },
  statusBar: { height: barHeight },
  drawerStatusBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: barHeight,
    backgroundColor: 'rgba(0, 0, 0, 0.251)',
  },
  unimplementedView: isDev
    ? { alignSelf: 'flex-start', borderColor: 'red', borderWidth: 1 }
    : {},
} as const;

export function drawerCommands(node: ISymbioteNode) {
  return {
    openDrawer: () => dispatchViewCommand(node, 'openDrawer', []),
    closeDrawer: () => dispatchViewCommand(node, 'closeDrawer', []),
  };
}

export function drawerHostBag(
  source: IDrawerBagProps,
  setOpened: (next: boolean) => void,
  statusBarColor: string | undefined,
): Record<string, unknown> {
  return Object.assign({}, source, {
    statusBarBackgroundColor: statusBarColor,
    drawerBackgroundColor: source.drawerBackgroundColor ?? 'white',
    style: [drawerStyles.base, source.style],
    onDrawerOpen: () => {
      setOpened(true);
      callDrawer(source.onDrawerOpen);
    },
    onDrawerClose: () => {
      setOpened(false);
      callDrawer(source.onDrawerClose);
    },
    onDrawerSlide: (event: ISymbioteEvent) => {
      callDrawer(source.onDrawerSlide, event);
      if (source.keyboardDismissMode === DISMISS_ON_DRAG) Keyboard.dismiss();
    },
    onDrawerStateChanged: (event: ISymbioteEvent) => {
      const rawState = fieldOf(fieldOf(event, 'nativeEvent'), 'drawerState');
      const state: IDrawerStateName | undefined =
        typeof rawState === 'number' ? DRAWER_STATES[rawState] : undefined;
      if (state !== undefined) callDrawer(source.onDrawerStateChanged, state);
    },
  });
}
