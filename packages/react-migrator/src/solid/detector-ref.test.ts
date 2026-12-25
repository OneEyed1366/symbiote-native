import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createComponent, createSignal, type Component } from 'solid-js';
import { findNodeHandle, mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { afterAll, assert, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portPackage, PORT_TARGET } from '../port/port-package';
import { statusOf } from '../port/rules-harness';

const ports = join(import.meta.dirname, '../../.ports');
mkdirSync(ports, { recursive: true });
const scratch = mkdtempSync(join(ports, 'solid-detector-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
const fabric = installRecordingFabric();
const target = PORT_TARGET.solid;

function detector(init: string, hook: string) {
  const root = mkdtempSync(join(scratch, 'case-'));
  const source = join(root, 'in');
  mkdirSync(source);
  writeFileSync(
    join(source, 'index.tsx'),
    `
    import { useLayoutEffect } from 'react';
    import { useViewRefHandler } from './handler';
    import { Wrap, AnimatedWrap } from './Wrap';
    export const calls: unknown[] = [];
    export function GestureDetector(props: { animated: boolean; label: string }) {
      const refHandler = ${init};
      useLayoutEffect(() => { calls.push('mount'); }, []);
      if (props.animated) return <AnimatedWrap ref={refHandler} label={props.label} />;
      else return <Wrap ref={refHandler} label={props.label} />;
    }
  `,
  );
  writeFileSync(
    join(source, 'Wrap.tsx'),
    `
    import React from 'react';
    import { View } from 'react-native';
    export class Wrap extends React.Component<{ label: string }> {
      getHostInstance() { return this.props.label; }
      render() { return <View testID={this.props.label} />; }
    }
    export const AnimatedWrap = Wrap;
  `,
  );
  if (hook) writeFileSync(join(source, 'handler.ts'), hook);
  return portPackage(source, join(root, 'out'), target);
}

const handler = `
  import { useCallback } from 'react';
  export function useViewRefHandler(calls: unknown[]) {
    const refHandler = useCallback((node: unknown) => { calls.push(node); }, [calls]);
    return refHandler;
  }
`;

it('attaches the wrapper before layout and drops each instance once', async () => {
  const result = detector('useViewRefHandler(calls)', handler);
  expect(statusOf(result, 'GestureDetector')).toBe('ported');
  expect(typecheckPort(result.outDir, target)).toEqual([]);
  const port: {
    GestureDetector: Component<{ animated: boolean; label: string }>;
    calls: unknown[];
  } = await import(/* @vite-ignore */ join(result.outDir, result.entryOut));
  const [animated, setAnimated] = createSignal(false);
  const [label, setLabel] = createSignal('first');
  const root = 90_887;
  fabric.reset();
  mount(root, () =>
    createComponent(port.GestureDetector, {
      get animated() {
        return animated();
      },
      get label() {
        return label();
      },
    }),
  );
  const instance = expect.objectContaining({
    getHostInstance: expect.any(Function),
  });
  try {
    expect(port.calls).toEqual([instance, 'mount']);
    setLabel('second');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(fabric.find(node => node.props.testID === 'second')).toBeDefined();
    expect(port.calls).toHaveLength(2);
    setAnimated(true);
    expect(port.calls).toEqual([instance, 'mount', null, instance]);
    expect(port.calls[3]).not.toBe(port.calls[0]);
  } finally {
    unmount(root);
  }
  expect(port.calls).toEqual([instance, 'mount', null, instance, null]);
});

it('keeps an unresolved hook diagnostic', () => {
  const result = detector('useViewRefHandler(calls)', '');
  expect(typecheckPort(result.outDir, target)).toContainEqual(
    expect.stringContaining("Cannot find module './handler'"),
  );
});

it('refuses an arbitrary local object as a callback', () => {
  const result = detector('{}', handler);
  expect(statusOf(result, 'GestureDetector')).toBe(
    'a ref other than the forwarded one',
  );
});

function virtualDetector(init: string) {
  const root = mkdtempSync(join(scratch, 'virtual-'));
  const source = join(root, 'in');
  mkdirSync(source);
  writeFileSync(
    join(source, 'index.tsx'),
    `
    import { useCallback, useEffect, useRef, useState } from 'react';
    import { View, Text, findNodeHandle } from 'react-native';
    import { Wrap } from './Wrap';
    export const events: unknown[] = [];
    export const registrations: unknown[] = [];
    export function VirtualDetector(props: { label: string; swap?: boolean }) {
      const viewRef = useRef<unknown>(null);
      const [view, setView] = useState<unknown>(null);
      ${init}
      useEffect(() => {
        if (!view) return;
        registrations.push(view);
        return () => { registrations.push(null); };
      }, [view]);
      return (
        <Wrap ref={handleRef}>
          {props.swap
            ? <Text testID={props.label} />
            : <View testID={props.label} />}
        </Wrap>
      );
    }
  `,
  );
  writeFileSync(
    join(source, 'Wrap.tsx'),
    `
    import React, { useCallback, type PropsWithChildren } from 'react';
    type WrapProps = PropsWithChildren<{ ref?: (node: unknown) => void }>;
    export const Wrap: React.FunctionComponent<WrapProps> = ({ ref, children }) => {
      let child: any;
      try { child = React.Children.only(children); }
      catch { throw new Error('one element required'); }
      const attachRef = useCallback((instance: unknown) => ref?.(instance), [ref]);
      return React.cloneElement(child, { collapsable: false, ref: attachRef }, child.props.children);
    };
  `,
  );
  return portPackage(source, join(root, 'out'), target);
}

it('attaches, updates and detaches a local useCallback ref on VirtualDetector Wrap', async () => {
  const result = virtualDetector(`
    const handleRef = useCallback((node: unknown) => {
      viewRef.current = node;
      events.push(findNodeHandle(node));
      setView(node);
    }, [props.swap]);
  `);
  expect(statusOf(result, 'VirtualDetector')).toBe('ported');
  expect(typecheckPort(result.outDir, target)).toEqual([]);
  const port: {
    VirtualDetector: Component<{ label: string; swap?: boolean }>;
    events: unknown[];
    registrations: unknown[];
  } = await import(/* @vite-ignore */ join(result.outDir, result.entryOut));
  const [label, setLabel] = createSignal('first');
  const [swap, setSwap] = createSignal(false);
  const root = 90_888;
  fabric.reset();
  const live = createLiveTree(fabric);
  mount(root, () =>
    createComponent(port.VirtualDetector, {
      get label() {
        return label();
      },
      get swap() {
        return swap();
      },
    }),
  );
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const wrapped = (testID: string) =>
      live.findLive(
        live.appRoot(),
        node =>
          node.props.testID === testID && node.props.collapsable === false,
      )?.handle;
    const first = wrapped('first');
    const firstTag = findNodeHandle(first);
    assert(firstTag !== null);
    expect(port.events).toEqual([firstTag]);
    expect(port.registrations).toEqual([first]);
    setLabel('second');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(port.events).toHaveLength(1);
    setSwap(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    const second = wrapped('second');
    const secondTag = findNodeHandle(second);
    assert(secondTag !== null);
    expect(second).not.toBe(first);
    expect(port.events).toEqual([firstTag, null, secondTag]);
    expect(port.registrations).toEqual([first, null, second]);
  } finally {
    unmount(root);
  }
  expect(port.events).toEqual([
    expect.any(Number),
    null,
    expect.any(Number),
    null,
  ]);
  expect(port.registrations).toEqual([
    expect.any(Object),
    null,
    expect.any(Object),
    null,
  ]);
});

it('refuses a non-constant local callback ref on VirtualDetector Wrap', () => {
  const result = virtualDetector(`
    let handleRef = (node: unknown) => { events.push(node); };
    handleRef = (node: unknown) => { events.push(node); };
  `);
  expect(statusOf(result, 'VirtualDetector')).toBe(
    'a ref other than the forwarded one',
  );
});

it('refuses a local useRef on a handleless VirtualDetector Wrap', () => {
  const result = virtualDetector(`
    const handleRef = viewRef;
  `);
  expect(statusOf(result, 'VirtualDetector')).toBe(
    'a ref other than the forwarded one',
  );
});

it('keeps generic type parameters on a ported Solid component', () => {
  const root = mkdtempSync(join(scratch, 'generic-'));
  const source = join(root, 'in');
  mkdirSync(source);
  writeFileSync(
    join(source, 'index.tsx'),
    `
    import { View } from 'react-native';
    type GestureProps<TConfig, THandlerData, TExtendedHandlerData extends THandlerData> = {
      config: TConfig;
      data: THandlerData;
      extended: TExtendedHandlerData;
    };
    export function VirtualDetector<
      TConfig,
      THandlerData,
      TExtendedHandlerData extends THandlerData,
    >(props: GestureProps<TConfig, THandlerData, TExtendedHandlerData>) {
      return <View testID={String(props.config)} />;
    }
    export function SingleGeneric<T>(props: { value: T }) {
      return <View testID={String(props.value)} />;
    }
  `,
  );
  const result = portPackage(source, join(root, 'out'), target);
  expect(statusOf(result, 'VirtualDetector')).toBe('ported');
  expect(statusOf(result, 'SingleGeneric')).toBe('ported');
  expect(typecheckPort(result.outDir, target)).toEqual([]);
});
