// The GENERATED Svelte port of upstream safe-area, diffed with the upstream React tree
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setNativeViewConfigSource } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { createLiveTree, installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import {
  SAFE_AREA_CORNER,
  SAFE_AREA_INITIAL_INSETS,
  SAFE_AREA_LISTENER,
  SAFE_AREA_REF,
  SAFE_AREA_SCREEN,
  viewNameOf,
} from '../../fixtures/safe-area-context/scenarios';

// The port is written before the mocks register: a mock of a missing path never matches
await vi.hoisted(async () => {
  const { fileURLToPath: toPath } = await import('node:url');
  const migrator = await import('../port/port-package');
  const upstream = toPath(new URL('../../node_modules/react-native-safe-area-context/src', import.meta.url));
  const out = toPath(new URL('../../.ports/oracle/safe-area-context/svelte', import.meta.url));
  migrator.portPackage(upstream, out, migrator.PORT_TARGET.svelte);
});

// A codegen spec needs the TurboModule registry, which a headless run does not have
vi.mock('../../.ports/oracle/safe-area-context/svelte/specs/NativeSafeAreaProvider', () => ({
  default: 'RNCSafeAreaProvider',
}));
vi.mock('../../.ports/oracle/safe-area-context/svelte/specs/NativeSafeAreaView', () => ({
  default: 'RNCSafeAreaView',
}));

// A computed path, so the fixture loads after the port it imports is written
const treeFile = fileURLToPath(new URL('./fixtures/tree.svelte', import.meta.url));
const { default: tree } = await import(/* @vite-ignore */ treeFile);

const ROOT_TAG = 90_619;
const PROVIDER_VIEW = 'RNCSafeAreaProvider';
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

setNativeViewConfigSource(name =>
  name === PROVIDER_VIEW
    ? { directEventTypes: { topInsetsChange: { registrationName: 'onInsetsChange' } } }
    : undefined,
);

const INSETS = { top: 47, right: 0, bottom: 34, left: 0 };
const FRAME = { x: 0, y: 0, width: 390, height: 844 };
const METRICS = { insets: INSETS, frame: FRAME };

let renders = 0;

const collect = (into: unknown[]) => (handle: unknown): void => void into.push(handle);

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

// The Svelte adapter mounts under a view of its own, which is no part of what the port paints
function screen(): string {
  const surface = live.nodeOf(live.appRoot());
  expect(surface.children.map(each => each.viewName)).toEqual(['RCTView']);
  const painted = surface.children.flatMap(wrapper => wrapper.children);
  return `${surface.viewName}(${painted.map(node => live.serialize(node.handle)).join('')})`;
}

function fireInsets(nativeEvent: Record<string, unknown>): void {
  const target = fabric.find(each => each.viewName === PROVIDER_VIEW)?.instanceHandle;
  if (typeof target !== 'object' || target === null) {
    throw new Error(`no ${PROVIDER_VIEW} was created`);
  }
  fabric.fireEvent(target, 'topInsetsChange', nativeEvent);
}

async function renderScenario(scenario: string, metrics: object = METRICS): Promise<void> {
  const onRender = (): void => {
    renders += 1;
  };
  mount(ROOT_TAG, tree, { scenario, metrics, onRender });
  await tick();
}

beforeEach(() => {
  fabric.reset();
  renders = 0;
});
afterEach(() => unmount(ROOT_TAG));

describe('the generated Svelte safe-area port against the upstream React tree', () => {
  it('paints what upstream paints on mount', async () => {
    await renderScenario('probe');

    expect(screen()).toBe(SAFE_AREA_SCREEN.mounted);
  });

  it('paints what upstream paints after a native insets event', async () => {
    await renderScenario('probe');

    fireInsets({ insets: { ...INSETS, top: 59 }, frame: { ...FRAME, width: 430 } });
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterInsetsEvent);
  });

  it('keeps the frame when an event carries none, as upstream', async () => {
    await renderScenario('probe');

    fireInsets({ insets: { ...INSETS, top: 59 } });
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterFramelessEvent);
  });

  it('lets a nested Provider inherit its parent metrics, as upstream', async () => {
    await renderScenario('nested');

    expect(screen()).toBe(SAFE_AREA_SCREEN.nested);
  });

  const renderCorner = (): Promise<void> => renderScenario('corner', SAFE_AREA_CORNER.metrics);

  it('gives each axis its corner insets, and the regular ones to an axis without them', async () => {
    await renderCorner();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerMounted);
  });

  it('repaints the corner readers on an event that carries corner insets', async () => {
    await renderCorner();

    fireInsets(SAFE_AREA_CORNER.cornerEvent);
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterEvent);
  });

  it('moves both axes with the regular insets on an event without corner ones', async () => {
    await renderCorner();

    fireInsets(SAFE_AREA_CORNER.plainEvent);
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterPlainEvent);
  });

  it('starts every axis from `initialSafeAreaInsets` with no metrics, as upstream', async () => {
    mount(ROOT_TAG, tree, {
      scenario: 'corner',
      metrics: null,
      initialSafeAreaInsets: SAFE_AREA_INITIAL_INSETS,
    });
    await tick();

    expect(screen()).toBe(SAFE_AREA_SCREEN.fromInitialInsets);
  });

  async function mountListener(onChange: (data: unknown) => void): Promise<void> {
    mount(ROOT_TAG, tree, { scenario: 'listener', onChange });
    await tick();
  }

  it('paints what SafeAreaListener is given as children, with no Provider above', async () => {
    await mountListener(() => {});

    expect(screen()).toBe(SAFE_AREA_SCREEN.listener);
  });

  it('hands `onChange` of SafeAreaListener the insets and the frame of each event', async () => {
    const received: unknown[] = [];
    await mountListener(data => void received.push(data));

    fireInsets(SAFE_AREA_LISTENER.event);

    expect(received).toEqual([SAFE_AREA_LISTENER.change]);
  });

  it('fills the screen with SafeAreaListener and hands its view props on', async () => {
    await mountListener(() => {});

    const view = fabric.find(each => each.viewName === PROVIDER_VIEW);

    expect(view && payloadOf(view.handle)).toMatchObject({ flex: 1, pointerEvents: 'none' });
  });

  it('hands the insets to a Consumer through its child function, as upstream', async () => {
    await renderScenario('consumer');

    expect(screen()).toBe(SAFE_AREA_SCREEN.consumer);
  });

  it('hands the insets to a component wrapped by withSafeAreaInsets, beside its own props', async () => {
    await renderScenario('withInsets');

    expect(screen()).toBe(SAFE_AREA_SCREEN.withInsets);
  });

  it('paints what SafeAreaView is given as children inside its native view, as upstream', async () => {
    await renderScenario('viewChildren');

    expect(screen()).toBe(SAFE_AREA_SCREEN.viewChildren);
  });

  // `{@attach}` is how a Svelte caller takes a component's node
  it("hands a caller's attachment the native view of SafeAreaView and of SafeAreaProvider", async () => {
    const received: unknown[] = [];
    mount(ROOT_TAG, tree, { scenario: 'refs', metrics: METRICS, onHost: collect(received) });
    await tick();

    expect(received.map(viewNameOf).sort()).toEqual([SAFE_AREA_REF.provider, SAFE_AREA_REF.view]);
  });

  it("hands a caller's attachment through withSafeAreaInsets to the wrapped component", async () => {
    const received: unknown[] = [];
    mount(ROOT_TAG, tree, { scenario: 'wrappedRef', metrics: METRICS, onHost: collect(received) });
    await tick();

    expect(received.map(viewNameOf)).toEqual([SAFE_AREA_REF.wrapped]);
  });

  it('commits all four edges when SafeAreaView gets an array, as upstream', async () => {
    await renderScenario('edges');

    const view = fabric.find(each => each.viewName === 'RNCSafeAreaView');
    if (!view) throw new Error('no RNCSafeAreaView was created');
    expect(payloadOf(view.handle)).toMatchObject({
      edges: { top: 'additive', right: 'off', bottom: 'off', left: 'off' },
    });
  });

  it('does not repaint when the same insets and frame arrive again, as upstream', async () => {
    await renderScenario('probe');
    const afterMount = renders;

    fireInsets({ insets: { ...INSETS }, frame: { ...FRAME } });
    await tick();

    expect(renders).toBe(afterMount);
  });
});
