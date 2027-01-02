/** @jsxImportSource @symbiote-native/react */
import {
  Component,
  createElement,
  createRef,
  type ComponentClass,
} from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  mount,
  unmount,
  findNodeHandle,
  type IHostInstance,
} from '@symbiote-native/react';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { isSymbioteNode } from '@symbiote-native/engine';

const ROOT_TAG = 180;

const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

// Для `measureLayout` важна сама ссылка на соседний узел, а не только его координаты
let lastMeasureLayoutRelativeTo: unknown;
fabric.measure = (_handle, callback) => callback(1, 2, 100, 50, 11, 22);
fabric.measureInWindow = (_handle, callback) => callback(11, 22, 100, 50);
fabric.measureLayout = (_handle, relativeTo, _onFail, onSuccess) => {
  lastMeasureLayoutRelativeTo = relativeTo;
  onSuccess(9, 6, 100, 50);
};

beforeEach(() => fabric.reset());
afterEach(() => unmount(ROOT_TAG));

function mountApp() {
  const anchor = createRef<IHostInstance>();
  const box = createRef<IHostInstance>();
  mount(
    ROOT_TAG,
    <view style={styles.root}>
      <view ref={anchor} style={styles.anchor} />
      <view ref={box} style={styles.box} />
    </view>,
  );
  if (box.current == null || anchor.current == null)
    throw new Error('host refs handed back nothing');
  return { box: box.current, anchor: anchor.current };
}

const styles = {
  root: { flex: 1 },
  anchor: { width: 10, height: 10 },
  box: { width: 50, height: 50 },
};

describe('React imperative host-component ref API', () => {
  describe('Positive', () => {
    it('delivers measure (x, y, width, height, pageX, pageY)', () => {
      const { box } = mountApp();
      let seen = '';
      // Кортеж сохраняет порядок и число аргументов нативного вызова
      box.measure((...coordinates) => {
        seen = coordinates.join(',');
      });
      expect(seen).toBe('1,2,100,50,11,22');
    });

    it('delivers measureInWindow (x, y, width, height)', () => {
      const { box } = mountApp();
      let seen = '';
      box.measureInWindow((...coordinates) => {
        seen = coordinates.join(',');
      });
      expect(seen).toBe('11,22,100,50');
    });

    it('delivers measureLayout(relative, onSuccess) measured against the anchor', () => {
      const { box, anchor } = mountApp();
      let seen = '';
      box.measureLayout(anchor, (...coordinates) => {
        seen = coordinates.join(',');
      });
      expect(lastMeasureLayoutRelativeTo, 'forwarded the anchor itself').toBe(
        anchor,
      );
      expect(seen).toBe('9,6,100,50');
    });

    it('resolves findNodeHandle to the reactTag, idempotent on a number, null on null', () => {
      const { anchor } = mountApp();
      const anchorTag = findNodeHandle(anchor);
      expect(typeof anchorTag).toBe('number');
      expect(findNodeHandle(anchorTag)).toBe(anchorTag);
      expect(findNodeHandle(null)).toBeNull();
    });

    it('resolves a mounted class to its first native child', () => {
      const first = createRef<IHostInstance>();
      class Group extends Component {
        render() {
          return (
            <>
              <view ref={first} />
              <view />
            </>
          );
        }
      }
      const group = createRef<Group>();
      mount(ROOT_TAG, createElement(Group, { ref: group }));
      expect(group.current).toBeInstanceOf(Group);
      const tag = findNodeHandle(first.current);
      expect(typeof tag).toBe('number');
      expect(findNodeHandle(group.current)).toBe(tag);
    });

    it('returns null for a mounted class without native children', () => {
      class Empty extends Component {
        render() {
          return null;
        }
      }
      const ref = createRef<Empty>();
      mount(ROOT_TAG, createElement(Empty, { ref }));
      expect(ref.current).toBeInstanceOf(Empty);
      expect(findNodeHandle(ref.current)).toBeNull();
    });

    it('accepts a ComponentClass handle and returns null', () => {
      class Sample extends Component {
        render() {
          return null;
        }
      }
      const handle: ComponentClass<Record<string, unknown>> = Sample;
      expect(findNodeHandle(handle)).toBeNull();
    });

    it('merges a partial setNativeProps style onto the box instead of replacing it', async () => {
      const { box } = mountApp();
      if (!isSymbioteNode(box)) throw new Error('box ref is not a host node');
      box.setNativeProps({ style: { opacity: 0.25 } });
      await Promise.resolve();
      const payload = live.nodeOf(box).payload;
      expect(payload.opacity, 'setNativeProps re-committed the box').toBe(0.25);
      expect(payload.width).toBe(50);
      expect(payload.height).toBe(50);
    });
  });
});
