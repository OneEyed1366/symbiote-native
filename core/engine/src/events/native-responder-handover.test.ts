// Без `setIsJSResponder` родительский `ScrollView` перехватывает жест после `topTouchStart`
// На устройстве вместо `topTouchMove` приходил `topScroll`
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import {
  appendChild,
  removeChild,
  createElement,
  createSurface,
  setEventListener,
  type ISymbioteNode,
} from '../index';

const fabric = installRecordingFabric();
let nextRootTag = 9_900;

type ITree = {
  box: ISymbioteNode;
  sibling: ISymbioteNode;
  root: ISymbioteNode;
  surface: ReturnType<typeof createSurface>;
};

// Committed on purpose: the handover reads `committedOf(node).handle`, so an uncommitted tree
// exercises the early return instead of the call.
function mount(): ITree {
  const surface = createSurface((nextRootTag += 1));
  const root = createElement('RCTView');
  surface.appendChild(root);
  const box = createElement('RCTView');
  const sibling = createElement('RCTView');
  appendChild(root, box);
  appendChild(root, sibling);
  surface.commit();
  return { box, sibling, root, surface };
}

function wantsGesture(node: ISymbioteNode, blockNative: boolean): void {
  setEventListener(node, 'startShouldSetResponder', () => true);
  setEventListener(node, 'responderGrant', () => blockNative);
}

let tree: ITree;
beforeEach(() => {
  fabric.reset();
  tree = mount();
});

afterEach(() => {
  // The event layer is a process singleton; end the gesture so the next test starts unowned.
  fabric.fireEvent(tree.box, 'topTouchEnd', {
    touches: [],
    changedTouches: [],
  });
  fabric.reset();
});

describe('a granted responder is handed over to native', () => {
  it.each([50, 600])(
    'keeps the sibling press alive for %i ms after removing the responder',
    elapsed => {
      const { box, sibling, root, surface } = tree;
      const calls: string[] = [];
      wantsGesture(box, true);
      for (const event of ['pressIn', 'press', 'longPress', 'pressOut']) {
        setEventListener(box, event, () => calls.push(`removed:${event}`));
        setEventListener(sibling, event, () => calls.push(event));
      }
      const first = { identifier: 1, target: box, timestamp: 1 };
      const second = { identifier: 2, target: sibling, timestamp: 2 };
      vi.useFakeTimers();
      try {
        fabric.fireEvent(box, 'topTouchStart', {
          touches: [first],
          changedTouches: [first],
        });
        fabric.fireEvent(sibling, 'topTouchStart', {
          touches: [first, second],
          changedTouches: [second],
        });
        expect(calls).toEqual(['removed:pressIn', 'pressIn']);
        removeChild(root, box);
        surface.commit();
        vi.advanceTimersByTime(elapsed);
        fabric.fireEvent(sibling, 'topTouchEnd', {
          touches: [],
          changedTouches: [second],
        });
        vi.advanceTimersByTime(600);
        expect(calls).toEqual([
          'removed:pressIn',
          'pressIn',
          elapsed < 500 ? 'press' : 'longPress',
          'pressOut',
        ]);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('retains a moved responder but releases a detached subtree before the next touch', () => {
    const { root, surface, box, sibling } = tree;
    const child = createElement('RCTView');
    appendChild(box, child);
    surface.commit();
    const stale: string[] = [];
    wantsGesture(child, true);
    wantsGesture(sibling, false);
    setEventListener(child, 'pressOut', () => stale.push('out'));
    fabric.fireEvent(child, 'topTouchStart');
    removeChild(root, box);
    appendChild(root, box);
    surface.commit();
    const claims = () =>
      fabric.responderHandovers.map(item => item.isResponder);
    expect(claims()).toEqual([true]);
    removeChild(root, box);
    surface.commit();
    expect(claims()).toEqual([true, false]);
    fabric.fireEvent(sibling, 'topTouchStart');
    expect(claims()).toEqual([true, false, true]);
    expect(stale).toEqual([]);
  });

  it('claims the gesture on grant, with the taker s block answer', () => {
    wantsGesture(tree.box, true);

    fabric.fireEvent(tree.box, 'topTouchStart');

    expect(fabric.responderHandovers).toEqual([
      {
        handle: expect.anything(),
        isResponder: true,
        blockNativeResponder: true,
      },
    ]);
  });

  // The block flag is the taker's OWN answer, not a constant — RN reads it off the grant
  // dispatch's return. A responder that does not block still claims the gesture.
  it('passes false through when the taker does not block native', () => {
    wantsGesture(tree.box, false);

    fabric.fireEvent(tree.box, 'topTouchStart');

    expect(fabric.responderHandovers[0]?.blockNativeResponder).toBe(false);
    expect(fabric.responderHandovers[0]?.isResponder).toBe(true);
  });

  it('releases the claim when the last touch lifts', () => {
    wantsGesture(tree.box, true);
    fabric.fireEvent(tree.box, 'topTouchStart');

    fabric.fireEvent(tree.box, 'topTouchEnd', {
      touches: [],
      changedTouches: [],
    });

    expect(
      fabric.responderHandovers.map(handover => handover.isResponder),
    ).toEqual([true, false]);
  });

  it('releases the claim when the gesture is cancelled', () => {
    wantsGesture(tree.box, true);
    fabric.fireEvent(tree.box, 'topTouchStart');

    fabric.fireEvent(tree.box, 'topTouchCancel', {
      touches: [],
      changedTouches: [],
    });

    expect(
      fabric.responderHandovers.map(handover => handover.isResponder),
    ).toEqual([true, false]);
  });

  // The negative arm, and the reason the positive ones are readable: a node nobody claims for
  // must produce NO native call. Without this, "the handover happens" is satisfied by a handover
  // that happens unconditionally.
  it('makes no native call when no node wants the gesture', () => {
    fabric.fireEvent(tree.sibling, 'topTouchStart');

    expect(fabric.responderHandovers).toEqual([]);
  });
});
