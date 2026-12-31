// Local `useCallback` ref on a wrapper component in Svelte VirtualDetector
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAttachmentKey } from 'svelte/attachments';
import { afterEach, describe, expect, it } from 'vitest';
import {
  hostInstance,
  mount,
  unmount,
} from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/virtual-detector-ref-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_973;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const FILES = {
  'index.tsx': `
    import { useCallback, useRef, useState } from 'react';
    import type { PropsWithChildren } from 'react';
    import { findNodeHandle } from 'react-native';
    import { Wrap } from './Wrap';

    export function VirtualDetector({
      label,
      onTag,
      children,
    }: PropsWithChildren<{
      label: string;
      onTag: (tag: number, node: unknown) => void;
    }>) {
      const viewRef = useRef<unknown>(null);
      const [viewTag, setViewTag] = useState<number>(-1);

      const handleRef = useCallback(
        (node: unknown) => {
          viewRef.current = node;
          if (node) {
            const tag = findNodeHandle(node as never) ?? -1;
            setViewTag(tag);
            onTag(tag, node);
          } else {
            setViewTag(-1);
            onTag(-1, null);
          }
        },
        [children],
      );

      return (
        <Wrap ref={handleRef} label={label} viewTag={viewTag}>
          {children}
        </Wrap>
      );
    }
  `,
  'Wrap.tsx': `
    import type { PropsWithChildren } from 'react';
    import { View } from 'react-native';
    export const Wrap = ({
      label,
      viewTag,
      ...props
    }: PropsWithChildren<{
      label: string;
      viewTag: number;
    }>) => <View testID={label} accessibilityLabel={String(viewTag)} {...props} />;
  `,
};

type IParentHandle = {
  setLabel: (next: string) => void;
  setMounted: (next: boolean) => void;
};

describe('Svelte VirtualDetector local useCallback ref', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('ports VirtualDetector and typechecks cleanly', () => {
    const ported = portSource(
      'svelte-virtual-detector-ref',
      FILES,
      PORT_TARGET.svelte,
    );

    expect(statusOf(ported, 'VirtualDetector')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('attaches, updates props without reattaching, and detaches on unmount', async () => {
    const ported = portSource(
      'svelte-virtual-detector-ref-live',
      FILES,
      PORT_TARGET.svelte,
    );
    const loaded = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: Parent } = await import(/* @vite-ignore */ PARENT_FILE);

    const calls: Array<{ tag: number; node: unknown }> = [];
    let parent!: IParentHandle;
    mount(ROOT_TAG, Parent, {
      Target: loaded.VirtualDetector,
      register: (handle: IParentHandle) => {
        parent = handle;
      },
      initialLabel: 'first',
      onTag: (tag: number, node: unknown) => {
        calls.push({ tag, node });
      },
    });
    await tick();

    expect(calls).toHaveLength(1);
    const attached = hostInstance(calls[0].node);
    expect(attached).toBeDefined();

    parent.setLabel('second');
    await tick();
    expect(calls).toHaveLength(1);
    expect(fabric.find(node => node.props.testID === 'second')).toBeDefined();

    parent.setMounted(false);
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ tag: -1, node: null });
  });

  it('still refuses a local useRef passed to a component without a handle', () => {
    const ported = portSource(
      'svelte-virtual-detector-ref-unsupported',
      {
        'index.tsx': `
          import { useRef } from 'react';
          import { View } from 'react-native';
          const Plain = () => <View />;
          export function Holder() {
            const plain = useRef(null);
            return <Plain ref={plain} />;
          }
        `,
      },
      PORT_TARGET.svelte,
    );

    expect(statusOf(ported, 'Holder')).toBe(
      'a ref other than the forwarded one',
    );
  });
});

const REAL_WRAP_FILES = {
  'index.tsx': `
    import type { PropsWithChildren, Ref } from 'react';
    import React, { useCallback } from 'react';
    import type { GestureResponderEvent } from 'react-native';

    type WrapRef = Ref<unknown>;
    type Capture = (event: GestureResponderEvent) => boolean;

    function assignRef(ref: WrapRef | undefined, instance: unknown) {
      if (typeof ref === 'function') return ref(instance);
      if (ref && 'current' in ref) {
        (ref as { current: unknown }).current = instance;
      }
      return undefined;
    }

    export const Wrap: React.FunctionComponent<
      PropsWithChildren<{
        ref?: WrapRef;
        onStartShouldSetResponderCapture?: Capture;
      }>
    > = ({ ref, children, onStartShouldSetResponderCapture }) => {
      let child: any;
      try {
        child = React.Children.only(children);
      } catch {
        throw new Error('VirtualGestureDetector expects one child');
      }
      const childRef = child.props.ref as WrapRef | undefined;
      const attachRef = useCallback(
        (instance: unknown) => {
          const childCleanup = assignRef(childRef, instance);
          const forwardedCleanup = assignRef(ref, instance);
          if (
            typeof childCleanup !== 'function' &&
            typeof forwardedCleanup !== 'function'
          ) {
            return undefined;
          }
          return () => {
            if (typeof childCleanup === 'function') childCleanup();
            else assignRef(childRef, null);
            if (typeof forwardedCleanup === 'function') forwardedCleanup();
            else assignRef(ref, null);
          };
        },
        [childRef, ref],
      );
      const childCapture = child.props.onStartShouldSetResponderCapture as
        | Capture
        | undefined;
      const handleCapture = useCallback(
        (event: GestureResponderEvent) => {
          onStartShouldSetResponderCapture?.(event);
          return childCapture?.(event) ?? false;
        },
        [onStartShouldSetResponderCapture, childCapture],
      );
      return React.cloneElement(child, {
        collapsable: false,
        ref: attachRef,
        onStartShouldSetResponderCapture: handleCapture,
      });
    };
  `,
};

describe('Svelte kept-view forwarded attachment filtering', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('ignores unrelated symbol-valued props while forwarding valid Svelte attachments on a real Wrap', async () => {
    const ported = portSource(
      'svelte-kept-view-attachment-filter',
      REAL_WRAP_FILES,
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'Wrap')).toBe('ported');

    const { Wrap } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { drawData } = await import(
      /* @vite-ignore */ join(ported.outDir, 'ported-component.ts')
    );
    const { CHILD_ITEMS } = await import(
      /* @vite-ignore */ join(ported.outDir, 'children.ts')
    );

    const events: string[] = [];
    let childNode: unknown;
    const child = drawData({
      type: 'RCTView',
      props: {
        testID: 'wrapped-child',
        ref: (node: unknown) => {
          events.push(node === null ? 'child:null' : 'child:attach');
          if (node !== null) childNode = node;
          return () => events.push('child:cleanup');
        },
        onStartShouldSetResponderCapture: () => {
          events.push('child:capture');
          return true;
        },
      },
      children: undefined,
    });
    const childSnippet = Object.defineProperty(() => {}, CHILD_ITEMS, {
      get: () => [child],
      configurable: true,
    });
    const unrelatedCalls: string[] = [];
    const unrelatedSymbol = Symbol('unrelated');
    const attachmentKey = createAttachmentKey();
    let attachedNode: unknown;

    mount(ROOT_TAG, Wrap, {
      [unrelatedSymbol]: (node: unknown) => {
        unrelatedCalls.push(
          node === null ? 'unrelated:null' : 'unrelated:attach',
        );
        return () => unrelatedCalls.push('unrelated:cleanup');
      },
      [attachmentKey]: (node: unknown) => {
        events.push(node === null ? 'attach:null' : 'attach:mount');
        if (node !== null) attachedNode = node;
        return () => events.push('attach:cleanup');
      },
      onStartShouldSetResponderCapture: () => {
        events.push('parent:capture');
        return false;
      },
      children: childSnippet,
    });
    await tick();

    expect(unrelatedCalls).toEqual([]);
    expect(attachedNode).toBeDefined();
    expect(childNode).toBe(attachedNode);
    expect(events).toEqual(['child:attach', 'attach:mount']);

    const wrapped = fabric.find(node => node.props.testID === 'wrapped-child');
    expect(wrapped).toBeDefined();
    expect(wrapped?.props.collapsable).toBe(false);

    unmount(ROOT_TAG);
    await tick();

    expect(unrelatedCalls).toEqual([]);
    expect(events).toEqual([
      'child:attach',
      'attach:mount',
      'child:cleanup',
      'attach:cleanup',
    ]);
  });

  it('does not forward ref when only an unrelated symbol-valued prop is present', async () => {
    const ported = portSource(
      'svelte-kept-view-unrelated-only',
      REAL_WRAP_FILES,
      PORT_TARGET.svelte,
    );
    const { Wrap } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { drawData } = await import(
      /* @vite-ignore */ join(ported.outDir, 'ported-component.ts')
    );
    const { CHILD_ITEMS } = await import(
      /* @vite-ignore */ join(ported.outDir, 'children.ts')
    );

    const childEvents: string[] = [];
    const child = drawData({
      type: 'RCTView',
      props: {
        testID: 'wrapped-only-unrelated',
        ref: (node: unknown) => {
          childEvents.push(node === null ? 'child:null' : 'child:attach');
        },
      },
      children: undefined,
    });
    const childSnippet = Object.defineProperty(() => {}, CHILD_ITEMS, {
      get: () => [child],
      configurable: true,
    });
    const unrelatedCalls: string[] = [];
    const unrelatedSymbol = Symbol('unrelated-only');

    mount(ROOT_TAG, Wrap, {
      [unrelatedSymbol]: () => {
        unrelatedCalls.push('unrelated:attach');
        return () => unrelatedCalls.push('unrelated:cleanup');
      },
      children: childSnippet,
    });
    await tick();
    unmount(ROOT_TAG);
    await tick();

    expect(unrelatedCalls).toEqual([]);
    expect(childEvents).toEqual(['child:attach', 'child:null']);
  });
});
