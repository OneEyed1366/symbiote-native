import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, ViewChild, signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findNodeHandle,
  mount,
  registerComposedComponent,
  SYMBIOTE_ELEMENTS,
  unmount,
} from '@symbiote-native/angular';
import { listenerFor } from '@symbiote-native/engine';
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

  export type { WrapRef };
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

        if (!hasCleanup) {
          return undefined;
        }

        return () => {
          if (typeof childCleanup === 'function') {
            childCleanup();
          } else {
            assignRef(childRef, null);
          }
          if (typeof forwardedCleanup === 'function') {
            forwardedCleanup();
          } else {
            assignRef(ref, null);
          }
        };
      },
      [childRef, ref],
    );

    const childOnStartShouldSetResponderCapture =
      child.props.onStartShouldSetResponderCapture as
        | ((event: GestureResponderEvent) => boolean)
        | undefined;

    const handleStartShouldSetResponderCapture = useCallback(
      (event: GestureResponderEvent) => {
        onStartShouldSetResponderCapture?.(event);
        return childOnStartShouldSetResponderCapture?.(event) ?? false;
      },
      [onStartShouldSetResponderCapture, childOnStartShouldSetResponderCapture],
    );

    return React.cloneElement(
      child,
      {
        collapsable: false,
        ref: attachRef,
        onStartShouldSetResponderCapture: handleStartShouldSetResponderCapture,
      },
      child.props.children,
    );
  };
`;

const FILES = {
  'hostInstance.ts': HOST_INSTANCE,
  'utils.ts': UTILS,
  'index.tsx': WRAP_SOURCE,
};

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('Angular VirtualDetector Wrap', () => {
  const fabric = installRecordingFabric();
  const root = 91_201;

  afterEach(() => {
    unmount(root);
    fabric.reset();
  });

  it('ports Wrap, compiles under strict AOT, and patches the projected view in place', async () => {
    const port = portSource('angular-virtual-wrap', FILES, PORT_TARGET.angular);
    expect(statusOf(port, 'Wrap')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { Wrap } = await import(/* @vite-ignore */ `${aotDir}/index.js`);

    const calls: string[] = [];
    const wrapCapture = signal((_event: unknown) => {
      calls.push('wrap-1');
      return false;
    });
    const childCapture = signal((_event: unknown) => {
      calls.push('child-1');
      return true;
    });
    const cleanup = vi.fn();
    const firstRef = vi.fn(() => cleanup);
    const activeRef = signal<unknown>(firstRef);
    let capturedWrap: unknown;

    @Component({
      selector: 'virtual-wrap-host',
      imports: [Wrap, SYMBIOTE_ELEMENTS],
      template:
        '<Wrap #w [ref]="activeRef()" [onStartShouldSetResponderCapture]="wrapCapture()"><view testID="inner" [onStartShouldSetResponderCapture]="childCapture()" /></Wrap>',
    })
    class Host {
      readonly activeRef = activeRef;
      readonly wrapCapture = wrapCapture;
      readonly childCapture = childCapture;
      @ViewChild('w') set wrap(value: unknown) {
        capturedWrap = value;
      }
    }

    registerComposedComponent('virtual-wrap-host');
    mount(root, Host);
    await settle();

    const live = createLiveTree(fabric);
    const matches = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'inner',
    );
    expect(matches).toHaveLength(1);
    const [inner] = matches;
    expect(inner?.props.collapsable).toBe(false);
    expect(inner?.handle).toBeDefined();
    expect(findNodeHandle(capturedWrap)).toBe(findNodeHandle(inner?.handle));
    expect(firstRef).toHaveBeenCalledTimes(1);
    expect(firstRef).toHaveBeenCalledWith(inner?.handle);

    const capture = listenerFor(
      inner!.handle,
      'startShouldSetResponderCapture',
    );
    expect(typeof capture).toBe('function');
    expect(capture?.({} as never)).toBe(true);
    expect(calls).toEqual(['wrap-1', 'child-1']);

    calls.length = 0;
    wrapCapture.set((_event: unknown) => {
      calls.push('wrap-2');
      return true;
    });
    childCapture.set((_event: unknown) => {
      calls.push('child-2');
      return false;
    });
    await settle();

    const updatedCapture = listenerFor(
      inner!.handle,
      'startShouldSetResponderCapture',
    );
    expect(updatedCapture?.({} as never)).toBe(false);
    expect(calls).toEqual(['wrap-2', 'child-2']);

    const secondRef = vi.fn();
    activeRef.set(secondRef);
    await settle();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(secondRef).toHaveBeenCalledTimes(1);
    expect(secondRef).toHaveBeenCalledWith(inner?.handle);

    const boxRef = { current: null as unknown };
    activeRef.set(boxRef);
    await settle();
    expect(secondRef).toHaveBeenCalledWith(null);
    expect(boxRef.current).toBe(inner?.handle);

    unmount(root);
    expect(boxRef.current).toBeNull();
  });

  it('rejects missing or multiple projected children', async () => {
    const port = portSource(
      'angular-virtual-wrap-invalid',
      FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Wrap')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { Wrap } = await import(/* @vite-ignore */ `${aotDir}/index.js`);

    @Component({
      selector: 'virtual-wrap-empty',
      imports: [Wrap],
      template: '<Wrap></Wrap>',
    })
    class EmptyHost {}
    registerComposedComponent('virtual-wrap-empty');
    expect(() => mount(root, EmptyHost)).toThrow(
      'VirtualGestureDetector expects exactly one React element as its child',
    );
    unmount(root);

    @Component({
      selector: 'virtual-wrap-many',
      imports: [Wrap, SYMBIOTE_ELEMENTS],
      template: '<Wrap><view testID="a" /><view testID="b" /></Wrap>',
    })
    class ManyHost {}
    registerComposedComponent('virtual-wrap-many');
    expect(() => mount(root, ManyHost)).toThrow(
      'VirtualGestureDetector expects exactly one React element as its child',
    );
  });
});
