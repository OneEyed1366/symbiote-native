// The six imperative methods of a host ref: shared on the PROTOTYPE, no-op while uncommitted.
// `measure*` go through `treeHost()`, not the global Fabric slot other module tests stub

import { beforeEach, describe, expect, it } from 'vitest';
import {
  createElement,
  createSurface,
  toPublicInstance,
  type ISymbioteNode,
} from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';

const ROOT_TAG = 77;
const METHOD_NAMES = [
  'measure',
  'measureInWindow',
  'measureLayout',
  'setNativeProps',
  'focus',
  'blur',
] as const;

const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

function methodOf(node: ISymbioteNode, name: string): unknown {
  return Reflect.get(node, name);
}

// Mount + commit a fresh public instance as the app's single child, so commit.ts's
// internal mirror has a record for it (every grafted method reads that record to
// resolve the node's CURRENT Fabric handle).
function mountCommitted(): ReturnType<typeof toPublicInstance> {
  const surface = createSurface(ROOT_TAG);
  const instance = toPublicInstance(createElement('RCTView'));
  surface.appendChild(instance);
  surface.commit();
  return instance;
}

beforeEach(() => {
  fabric.reset();
  fabric.measure = (_handle, callback) => callback(1, 2, 30, 40, 5, 6);
  fabric.measureInWindow = (_handle, callback) => callback(10, 20, 30, 40);
  fabric.measureLayout = (_handle, _relativeTo, _onFail, onSuccess) =>
    onSuccess(1, 2, 30, 40);
});

describe('toPublicInstance', () => {
  it('exposes the six imperative methods on every retained node', () => {
    const instance = toPublicInstance(createElement('RCTView'));
    for (const name of METHOD_NAMES) {
      expect(typeof methodOf(instance, name), `${name} is a function`).toBe(
        'function',
      );
    }
  });

  // why: this is the whole reason the methods moved off the node. A per-node graft allocated six
  // closures and one object literal EVERY node -- 54 000 closures on a 1 000-row create, and GC
  // was the largest bucket in the profile at 30% of the window. Reintroducing an Object.assign
  // graft would pass every other test in this file; only own-property placement catches it.
  it('keeps the methods on the shared prototype, not on the node', () => {
    const first = toPublicInstance(createElement('RCTView'));
    const second = toPublicInstance(createElement('RCTView'));
    for (const name of METHOD_NAMES) {
      expect(Object.hasOwn(first, name), `${name} is not an own property`).toBe(
        false,
      );
      expect(methodOf(first, name), `${name} is shared`).toBe(
        methodOf(second, name),
      );
    }
  });

  // why: adapters key their own commit mirror (React's Fiber stateNode, Vue's host
  // node) off this exact object identity -- it must never return a wrapper, or a
  // caller's own ref would point at the wrong object.
  it('returns the SAME node identity', () => {
    const node = createElement('RCTView');
    expect(toPublicInstance(node)).toBe(node);
  });

  // why: a component's render can call toPublicInstance repeatedly (every re-render
  // re-touches the ref) -- a method reference an adapter cached must stay valid.
  it('is idempotent: a second call returns the same instance with the same methods', () => {
    const first = toPublicInstance(createElement('RCTView'));
    const measureBefore = methodOf(first, 'measure');
    const second = toPublicInstance(first);
    expect(second).toBe(first);
    expect(methodOf(second, 'measure')).toBe(measureBefore);
  });

  describe('setNativeProps', () => {
    // why: this is the escape hatch libraries (reanimated) use to bypass a full
    // re-render for a hot-path prop update -- it must reach the real committed view.
    it('drives a prop change through to the committed view', async () => {
      const instance = mountCommitted();
      instance.setNativeProps({ nativeID: 'grafted' });
      // Coalesced with every other write made in this task; it lands at the microtask boundary,
      // still well before the frame paints. This is the ref-facing half of that contract.
      await Promise.resolve();
      expect(live.nodeOf(instance).payload.nativeID).toBe('grafted');
    });

    // why: a ref call before the node is ever committed (e.g. an effect racing the
    // first commit) must not throw -- it silently no-ops until the node exists on Fabric.
    it('is a no-op when the node has not been committed yet', () => {
      const instance = toPublicInstance(createElement('RCTView'));
      expect(() =>
        instance.setNativeProps({ nativeID: 'ignored' }),
      ).not.toThrow();
    });
  });

  describe('measure / measureInWindow', () => {
    // why: measure must resolve the node's CURRENT committed Fabric handle and
    // report back exactly what native returned, unmodified -- libraries read
    // pageX/pageY off this for absolute positioning.
    it('measure() reports the frame from the committed handle', () => {
      const instance = mountCommitted();
      let reported: number[] = [];
      instance.measure((...frame) => {
        reported = frame;
      });
      expect(reported).toEqual([1, 2, 30, 40, 5, 6]);
    });

    it('measureInWindow() reports the window-relative frame from the committed handle', () => {
      const instance = mountCommitted();
      let reported: number[] = [];
      instance.measureInWindow((x, y, width, height) => {
        reported = [x, y, width, height];
      });
      expect(reported).toEqual([10, 20, 30, 40]);
    });

    // why: a ref that measures before its node ever committed must not throw or
    // invoke the callback with garbage -- it silently no-ops.
    it('measure() is a no-op that never invokes the callback when uncommitted', () => {
      const instance = toPublicInstance(createElement('RCTView'));
      let called = false;
      expect(() => instance.measure(() => (called = true))).not.toThrow();
      expect(called).toBe(false);
    });
  });

  describe('measureLayout', () => {
    // why: this is the whole point of measureLayout over plain measure -- reporting
    // a frame relative to a caller-chosen node (a scroll container computing an
    // item's offset), not the window.
    it('reports the frame relative to a committed sibling node', () => {
      const surface = createSurface(ROOT_TAG);
      const instance = toPublicInstance(createElement('RCTView'));
      const relative = toPublicInstance(createElement('RCTView'));
      surface.appendChild(instance);
      surface.appendChild(relative);
      surface.commit();

      let reported: number[] = [];
      instance.measureLayout(relative, (left, top, width, height) => {
        reported = [left, top, width, height];
      });
      expect(reported).toEqual([1, 2, 30, 40]);
    });

    // RN's signature takes a raw tag, but only a host node has a record in the commit mirror.
    // A number must no-op instead of crashing on a missing `.component`
    it('is a no-op when the relative target is a raw tag number, not a host node', () => {
      const instance = mountCommitted();
      let onFailCalled = false;
      let onSuccessCalled = false;
      expect(() =>
        instance.measureLayout(
          42,
          () => (onSuccessCalled = true),
          () => (onFailCalled = true),
        ),
      ).not.toThrow();
      expect(onSuccessCalled).toBe(false);
      expect(onFailCalled).toBe(false);
    });

    // why: both sides must be committed -- measuring relative to a node not yet on
    // Fabric has no real answer, so it silently no-ops rather than report a stale frame.
    it('is a no-op when the relative host node has not been committed', () => {
      const instance = mountCommitted();
      const uncommittedRelative = toPublicInstance(createElement('RCTView'));
      let called = false;
      expect(() =>
        instance.measureLayout(uncommittedRelative, () => (called = true)),
      ).not.toThrow();
      expect(called).toBe(false);
    });
  });

  describe('focus / blur', () => {
    // focus/blur are Fabric view commands, not props.
    // A library driving keyboard focus has to reach the native dispatch
    it('focus() dispatches a "focus" view command at the committed handle', () => {
      const instance = mountCommitted();
      instance.focus();
      expect(fabric.commands.map(command => command.commandName)).toEqual([
        'focus',
      ]);
    });

    it('blur() dispatches a "blur" view command at the committed handle', () => {
      const instance = mountCommitted();
      instance.blur();
      expect(fabric.commands.map(command => command.commandName)).toEqual([
        'blur',
      ]);
    });

    // why: calling focus() before the node is committed must not throw or dispatch
    // a command against a handle that doesn't exist yet.
    it('focus() is a no-op that dispatches nothing when uncommitted', () => {
      const instance = toPublicInstance(createElement('RCTView'));
      expect(() => instance.focus()).not.toThrow();
      expect(fabric.commands).toHaveLength(0);
    });
  });
});
