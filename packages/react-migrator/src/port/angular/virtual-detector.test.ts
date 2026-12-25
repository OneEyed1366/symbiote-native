import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findNodeHandle,
  mount,
  registerComposedComponent,
  SYMBIOTE_ELEMENTS,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const HOST_INSTANCE = `
  export type WrapRef = ((instance: unknown) => (() => void) | void) | { current: unknown } | null | undefined;
  export function assignRef(ref: WrapRef, instance: unknown): (() => void) | undefined {
    if (typeof ref === 'function') {
      const cleanup = ref(instance);
      return typeof cleanup === 'function' ? cleanup : undefined;
    }
    if (ref) ref.current = instance;
    return undefined;
  }
  export function preferHostInstance(instance: unknown) {
    return instance;
  }
`;

const UTILS = `
  export function tagMessage(message: string) {
    return '[RNGH] ' + message;
  }
`;

const WRAP_SOURCE = `
  import type { PropsWithChildren } from 'react';
  import React, { useCallback } from 'react';
  import type { GestureResponderEvent } from 'react-native';
  import type { WrapRef } from './hostInstance';
  import { assignRef, preferHostInstance } from './hostInstance';
  import { tagMessage } from './utils';

  export type WrapProps = PropsWithChildren<{
    ref?: WrapRef;
    onStartShouldSetResponderCapture?: (event: GestureResponderEvent) => boolean;
  }>;

  export const Wrap: React.FunctionComponent<WrapProps> = ({
    ref,
    children,
    onStartShouldSetResponderCapture,
  }) => {
    let child: any;
    try {
      child = React.Children.only(children);
    } catch (e) {
      throw new Error(
        tagMessage(
          'VirtualGestureDetector expects exactly one React element as its child. To use a gesture with multiple views, wrap them in a single parent view and attach the gesture to that.',
        ),
      );
    }
    const childRef = child.props.ref as WrapRef;
    const attachRef = useCallback(
      (instance: unknown) => {
        const childCleanup = assignRef(childRef, instance);
        const forwardedCleanup = assignRef(ref, preferHostInstance(instance));
        const hasCleanup =
          typeof childCleanup === 'function' ||
          typeof forwardedCleanup === 'function';
        if (!hasCleanup) return undefined;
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
      | ((event: GestureResponderEvent) => boolean)
      | undefined;
    const handleCapture = useCallback(
      (event: GestureResponderEvent) => {
        onStartShouldSetResponderCapture?.(event);
        return childCapture?.(event) ?? false;
      },
      [onStartShouldSetResponderCapture, childCapture],
    );
    return React.cloneElement(
      child,
      {
        collapsable: false,
        ref: attachRef,
        onStartShouldSetResponderCapture: handleCapture,
      },
      child.props.children,
    );
  };
`;

const DETECTOR_SOURCE = `
  import type { ComponentType, ReactElement, ReactNode } from 'react';
  import { Children, useCallback, useEffect, useRef, useState } from 'react';
  import { findNodeHandle } from 'react-native';
  import { Wrap } from './Wrap';

  interface VirtualDetectorProps {
    children?: ReactNode;
    onRegister: (node: unknown, tag: number) => void;
    onUnregister: (node: unknown, tag: number) => void;
    onRole: (child: unknown) => void;
    onMissing?: (name: string) => void;
  }

  function getChildName(children: unknown) {
    const { type } = Children.only(children) as ReactElement<
      unknown,
      string | ComponentType<unknown>
    >;
    return typeof type === 'string'
      ? type
      : (type.displayName ?? type.name ?? 'Unknown');
  }

  function useNativeGestureRole(
    _viewRef: { current: unknown },
    children: ReactNode,
    onRole: (child: unknown) => void,
  ) {
    useEffect(() => {
      onRole(children);
    }, [children, onRole]);
  }

  export function VirtualDetector(props: VirtualDetectorProps) {
    const viewRef = useRef<unknown>(null);
    const [viewTag, setViewTag] = useState<number>(-1);
    const [viewNode, setViewNode] = useState<unknown>(null);

    const handleRef = useCallback(
      (node: unknown) => {
        viewRef.current = node;
        setViewNode(node);
        if (node) {
          const tag = findNodeHandle(node as never);
          setViewTag(tag ?? -1);
        } else {
          setViewTag(-1);
        }
      },
      [props.children],
    );

    useNativeGestureRole(viewRef, props.children, props.onRole);

    const reportedRef = useRef(false);
    useEffect(() => {
      if (reportedRef.current || viewRef.current) return;
      reportedRef.current = true;
      props.onMissing?.(getChildName(props.children));
    });

    useEffect(() => {
      if (!viewNode) return;
      const registered = { node: viewNode, tag: viewTag };
      props.onRegister(registered.node, registered.tag);
      return () => {
        props.onUnregister(registered.node, registered.tag);
      };
    }, [viewNode, viewTag, props.onRegister, props.onUnregister]);

    return (
      <Wrap ref={handleRef} onStartShouldSetResponderCapture={() => false}>
        {props.children}
      </Wrap>
    );
  }
`;

const FILES = {
  'hostInstance.ts': HOST_INSTANCE,
  'utils.ts': UTILS,
  'Wrap.tsx': WRAP_SOURCE,
  'index.tsx': DETECTOR_SOURCE,
};

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('Angular VirtualDetector', () => {
  const fabric = installRecordingFabric();
  const root = 91_202;

  afterEach(() => {
    unmount(root);
    fabric.reset();
  });

  it('preserves children reads via projected host identity, registers tag, and unregisters on destroy', async () => {
    const port = portSource(
      'angular-virtual-detector',
      FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Wrap')).toBe('ported');
    expect(statusOf(port, 'VirtualDetector')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { VirtualDetector } = await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    );

    const onRegister = vi.fn();
    const onUnregister = vi.fn();
    const onRole = vi.fn();
    const onMissing = vi.fn();
    const showFirst = signal(true);

    @Component({
      selector: 'virtual-detector-host',
      imports: [VirtualDetector, SYMBIOTE_ELEMENTS],
      template:
        '<VirtualDetector [onRegister]="onRegister" [onUnregister]="onUnregister" [onRole]="onRole" [onMissing]="onMissing">@if (showFirst()) { <view testID="first" /> } @else { <view testID="second" /> }</VirtualDetector>',
    })
    class Host {
      readonly showFirst = showFirst;
      readonly onRegister = onRegister;
      readonly onUnregister = onUnregister;
      readonly onRole = onRole;
      readonly onMissing = onMissing;
    }

    registerComposedComponent('virtual-detector-host');
    mount(root, Host);
    await settle();

    const live = createLiveTree(fabric);
    const first = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'first',
    );
    expect(first?.handle).toBeDefined();
    const firstTag = findNodeHandle(first?.handle);
    expect(typeof firstTag).toBe('number');
    expect(onMissing).not.toHaveBeenCalled();
    expect(onRegister).toHaveBeenCalledWith(first?.handle, firstTag);
    expect(onRole).toHaveBeenCalled();
    expect(onRole.mock.calls.at(-1)?.[0]).toMatchObject({
      type: first?.handle.component,
    });

    showFirst.set(false);
    await settle();
    await settle();

    const second = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'second',
    );
    expect(second?.handle).toBeDefined();
    expect(second?.handle).not.toBe(first?.handle);
    const secondTag = findNodeHandle(second?.handle);
    expect(typeof secondTag).toBe('number');
    expect(onRegister.mock.calls.map(c => c[0])).toEqual([
      first?.handle,
      second?.handle,
    ]);
    expect(onUnregister).toHaveBeenCalledWith(first?.handle, firstTag);

    unmount(root);
    expect(onUnregister).toHaveBeenCalledWith(second?.handle, secondTag);
  });
});
