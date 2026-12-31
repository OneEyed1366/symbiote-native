import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

installRecordingFabric();

const wrapSource = `
import React, { useCallback, type PropsWithChildren, type Ref } from 'react';
type Handle = Ref<unknown> | undefined;
type Capture = (event: string) => boolean;
type Props = PropsWithChildren<{ ref?: Handle; onStartShouldSetResponderCapture?: Capture }>;
function assign(ref: Handle, value: unknown) {
  if (typeof ref === 'function') return ref(value);
  if (ref) ref.current = value;
}
export const Wrap: React.FunctionComponent<Props> = ({
  ref,
  children,
  onStartShouldSetResponderCapture,
}) => {
  let child: any;
  try { child = React.Children.only(children); }
  catch { throw new Error('one element required'); }
  const childRef = child.props.ref as Handle;
  const attach = useCallback((instance: unknown) => {
    const childCleanup = assign(childRef, instance);
    const parentCleanup = assign(ref, instance);
    if (typeof childCleanup !== 'function' && typeof parentCleanup !== 'function') return undefined;
    return () => {
      if (typeof childCleanup === 'function') childCleanup(); else assign(childRef, null);
      if (typeof parentCleanup === 'function') parentCleanup(); else assign(ref, null);
    };
  }, [childRef, ref]);
  const childCapture = child.props.onStartShouldSetResponderCapture as Capture | undefined;
  const onCapture = useCallback((event: string) => {
    onStartShouldSetResponderCapture?.(event);
    return childCapture?.(event) ?? false;
  }, [onStartShouldSetResponderCapture, childCapture]);
  return React.cloneElement(
    child,
    { collapsable: false, ref: attach, onStartShouldSetResponderCapture: onCapture },
    child.props.children,
  );
};
`;

it('Vue forwards ref prop to the cloned child, runs cleanups, and preserves responder order', async () => {
  const result = portSource(
    'relay-runtime/vue-sfc',
    { 'index.tsx': wrapSource },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(result, 'Wrap')).toBe('ported');
  const { Wrap } = await import(
    /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
  );

  const events: string[] = [];
  let childNode: unknown;
  let parentNode: unknown;
  const childRef = (node: unknown) => {
    events.push(node === null ? 'child:null' : 'child:attach');
    if (node !== null) childNode = node;
    return () => events.push('child:cleanup');
  };
  const parentRef = (node: unknown) => {
    events.push(node === null ? 'parent:null' : 'parent:attach');
    if (node !== null) parentNode = node;
    return () => events.push('parent:cleanup');
  };
  const parentCapture = (event: string) => {
    events.push(`parent:capture:${event}`);
    return false;
  };
  const childCapture = (event: string) => {
    events.push(`child:capture:${event}`);
    return true;
  };

  let mountedVNode: unknown;
  const root = 91_201;
  mount(
    root,
    defineComponent({
      render: () => {
        mountedVNode = h(
          Wrap,
          { ref: parentRef, onStartShouldSetResponderCapture: parentCapture },
          {
            default: () => [
              h('view', {
                ref: childRef,
                onStartShouldSetResponderCapture: childCapture,
              }),
            ],
          },
        );
        return mountedVNode as never;
      },
    }),
  );

  try {
    await nextTick();
    expect(parentNode).toBeDefined();
    expect(childNode).toBeDefined();
    expect(parentNode).toBe(childNode);
    expect(events).toEqual(['child:attach', 'parent:attach']);
    const viewVNode = (
      mountedVNode as {
        component?: {
          subTree?: {
            props?: {
              onStartShouldSetResponderCapture?: (e: string) => boolean;
            };
          };
        };
      }
    ).component?.subTree;
    expect(viewVNode?.props?.onStartShouldSetResponderCapture?.('tap')).toBe(
      true,
    );
    expect(events.slice(-2)).toEqual([
      'parent:capture:tap',
      'child:capture:tap',
    ]);
  } finally {
    unmount(root);
  }
  expect(events).toEqual([
    'child:attach',
    'parent:attach',
    'parent:capture:tap',
    'child:capture:tap',
    'child:cleanup',
    'parent:cleanup',
  ]);
});

it('Vue preserves ref bindings across unrelated updates, swaps changed callbacks, and cleans up once on unmount', async () => {
  const result = portSource(
    'relay-runtime/vue-sfc-updates',
    { 'index.tsx': wrapSource },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(result, 'Wrap')).toBe('ported');
  const { Wrap } = await import(
    /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
  );

  const events: string[] = [];
  const makeRef = (label: string) => (node: unknown) => {
    events.push(node === null ? `${label}:null` : `${label}:attach`);
    return () => events.push(`${label}:cleanup`);
  };
  const tick = ref(0);
  const currentParentRef = ref(makeRef('parent1'));
  let mountedVNode: {
    ref?: { r?: unknown } | null;
    component?: { proxy?: { $forceUpdate: () => void } };
  } | null = null;
  const childRef = makeRef('child');
  const root = 91_202;

  mount(
    root,
    defineComponent({
      render: () => {
        const vnode = h(
          Wrap,
          {
            ref: currentParentRef.value,
            onStartShouldSetResponderCapture: () => tick.value >= 0,
          },
          {
            default: () => [h('view', { ref: childRef })],
          },
        );
        mountedVNode = vnode;
        return vnode;
      },
    }),
  );

  try {
    await nextTick();
    expect(events).toEqual(['child:attach', 'parent1:attach']);
    expect(mountedVNode?.ref).not.toBeNull();

    // Unrelated update: same callbacks stay attached
    tick.value = 1;
    await nextTick();
    expect(events).toEqual(['child:attach', 'parent1:attach']);
    expect(mountedVNode?.ref).not.toBeNull();

    // Internal `$forceUpdate`: `vnode.ref` stays intact so ref remains attached
    const proxy = mountedVNode?.component?.proxy;
    proxy?.$forceUpdate();
    await nextTick();
    expect(events).toEqual(['child:attach', 'parent1:attach']);
    expect(mountedVNode?.ref).not.toBeNull();

    // Changed parent callback: previous cleanup runs once, new callback attaches once
    const parentRef2 = makeRef('parent2');
    currentParentRef.value = parentRef2;
    await nextTick();
    expect(events).toEqual([
      'child:attach',
      'parent1:attach',
      'child:cleanup',
      'parent1:cleanup',
      'child:attach',
      'parent2:attach',
    ]);
    expect(mountedVNode?.ref).not.toBeNull();
  } finally {
    unmount(root);
  }
  expect(events).toEqual([
    'child:attach',
    'parent1:attach',
    'child:cleanup',
    'parent1:cleanup',
    'child:attach',
    'parent2:attach',
    'child:cleanup',
    'parent2:cleanup',
  ]);
});
