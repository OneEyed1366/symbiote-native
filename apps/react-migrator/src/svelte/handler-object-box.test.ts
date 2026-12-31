// Handler object literals passed to typed hooks keep contextual parameter types in Svelte boxes

import '../slow-compile.fixture';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_941;
installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const probeFile = fileURLToPath(
  new URL('./fixtures/hook-probe.svelte', import.meta.url),
);

const TYPES_FILE = [
  'export type NativeEvent = { height: number; progress: number };',
  'export type KeyboardHandler = Partial<{',
  '  onStart: (e: NativeEvent) => void;',
  '  onMove: (e: NativeEvent) => void;',
  '  onInteractive: (e: NativeEvent) => void;',
  '  onEnd: (e: NativeEvent) => void;',
  '}>;',
].join('\n');

const HOOKS_FILE = [
  "import { useEffect } from 'react';",
  "import type { KeyboardHandler, NativeEvent } from './types';",
  'let active: KeyboardHandler | null = null;',
  'export const emit = (name: keyof KeyboardHandler, e: NativeEvent): void => {',
  '  active?.[name]?.(e);',
  '};',
  'export function useKeyboardHandler(handler: KeyboardHandler, deps?: unknown[]): void {',
  '  useEffect(() => {',
  '    active = handler;',
  '    return () => {',
  '      if (active === handler) active = null;',
  '    };',
  '  }, [handler, deps]);',
  '}',
].join('\n');

const VALUE_FILE = [
  "import { useRef } from 'react';",
  'export type SharedValue = { value: number; set: (next: number) => void };',
  'export function useSharedValue(initial: number): SharedValue {',
  '  const ref = useRef<SharedValue>({',
  '    value: initial,',
  '    set(next) { ref.current.value = next; },',
  '  });',
  '  return ref.current;',
  '}',
].join('\n');

type IEventName = 'onStart' | 'onMove' | 'onInteractive' | 'onEnd';
type IKeyboardEvent = { height: number; progress: number };

afterEach(() => {
  unmount(ROOT_TAG);
});

describe('handler objects boxed for typed Svelte hooks', () => {
  it('types and delivers events for a compat-style useAnimatedKeyboard hook', async () => {
    const files = {
      'index.ts': [
        "export { emit } from './hooks';",
        "export { KeyboardState, useAnimatedKeyboard } from './compat';",
        "export { useDynamicHandler } from './dynamic';",
      ].join('\n'),
      'types.ts': TYPES_FILE,
      'hooks.ts': HOOKS_FILE,
      'shared-value.ts': VALUE_FILE,
      'dynamic.ts': [
        "import { useState } from 'react';",
        "import { useKeyboardHandler } from './hooks';",
        "import type { NativeEvent } from './types';",
        'export const useDynamicHandler = () => {',
        '  const [enabled] = useState(true);',
        '  useKeyboardHandler(enabled ? { onStart: (e: NativeEvent) => { void e.height; } } : {}, [enabled]);',
        '  return enabled;',
        '};',
      ].join('\n'),
      'compat.ts': [
        "import { useKeyboardHandler } from './hooks';",
        "import { useSharedValue } from './shared-value';",
        'export const KeyboardState = {',
        '  UNKNOWN: 0,',
        '  OPENING: 1,',
        '  OPEN: 2,',
        '  CLOSING: 3,',
        '  CLOSED: 4,',
        '};',
        'export const useAnimatedKeyboard = () => {',
        '  const height = useSharedValue(0);',
        '  const state = useSharedValue(KeyboardState.UNKNOWN);',
        '  useKeyboardHandler(',
        '    {',
        '      onStart: (e) => {',
        '        state.set(e.height > 0 ? KeyboardState.OPENING : KeyboardState.CLOSING);',
        '      },',
        '      onMove: (e) => {',
        '        height.set(e.height);',
        '      },',
        '      onInteractive: (e) => {',
        '        height.set(e.height);',
        '      },',
        '      onEnd: (e) => {',
        '        state.set(e.height > 0 ? KeyboardState.OPEN : KeyboardState.CLOSED);',
        '        height.set(e.height);',
        '      },',
        '    },',
        '    [],',
        '  );',
        '  return { height, state };',
        '};',
      ].join('\n'),
    };

    const { outDir } = portSource(
      'svelte-compat-handler-box',
      files,
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(outDir, PORT_TARGET.svelte)).toEqual([]);

    const port = (await import(
      /* @vite-ignore */ join(outDir, 'index.ts')
    )) as {
      emit: (name: IEventName, e: IKeyboardEvent) => void;
      KeyboardState: Record<string, number>;
      useAnimatedKeyboard: () => {
        readonly current: {
          height: { value: number };
          state: { value: number };
        };
      };
    };
    const { default: probe } = await import(/* @vite-ignore */ probeFile);
    const captured: Array<{
      readonly current: { height: { value: number }; state: { value: number } };
    }> = [];
    mount(ROOT_TAG, probe, {
      hook: port.useAnimatedKeyboard,
      expose: (result: (typeof captured)[number]) => void captured.push(result),
    });
    await tick();

    const kb = captured[0].current;
    expect(kb.state.value).toBe(port.KeyboardState.UNKNOWN);
    port.emit('onStart', { height: 240, progress: 0 });
    expect(kb.state.value).toBe(port.KeyboardState.OPENING);
    port.emit('onMove', { height: 120, progress: 0.5 });
    expect(kb.height.value).toBe(120);
    port.emit('onInteractive', { height: 180, progress: 0.75 });
    expect(kb.height.value).toBe(180);
    port.emit('onEnd', { height: 240, progress: 1 });
    expect(kb.state.value).toBe(port.KeyboardState.OPEN);
    expect(kb.height.value).toBe(240);
    port.emit('onEnd', { height: 0, progress: 0 });
    expect(kb.state.value).toBe(port.KeyboardState.CLOSED);
    expect(kb.height.value).toBe(0);
  });

  it('types and delivers events for KeyboardAvoidingView-style animation hooks', async () => {
    const files = {
      'index.ts': [
        "export { emit } from './hooks';",
        "export { useKeyboardAnimation, useTranslateAnimation } from './kav-hooks';",
        "export { useDynamicHandler } from './dynamic';",
      ].join('\n'),
      'types.ts': TYPES_FILE,
      'hooks.ts': HOOKS_FILE,
      'shared-value.ts': VALUE_FILE,
      'dynamic.ts': [
        "import { useState } from 'react';",
        "import { useKeyboardHandler } from './hooks';",
        "import type { NativeEvent } from './types';",
        'export const useDynamicHandler = () => {',
        '  const [enabled] = useState(true);',
        '  useKeyboardHandler(enabled ? { onStart: (e: NativeEvent) => { void e.height; } } : {}, [enabled]);',
        '  return enabled;',
        '};',
      ].join('\n'),
      'kav-hooks.ts': [
        "import { useKeyboardHandler } from './hooks';",
        "import { useSharedValue } from './shared-value';",
        'export const useKeyboardAnimation = () => {',
        '  const heightWhenOpened = useSharedValue(0);',
        '  const height = useSharedValue(0);',
        '  const progress = useSharedValue(0);',
        '  const isClosed = useSharedValue(1);',
        '  useKeyboardHandler(',
        '    {',
        '      onStart: (e) => {',
        '        if (e.height > 0) {',
        '          isClosed.value = 0;',
        '          heightWhenOpened.value = e.height;',
        '        }',
        '      },',
        '      onMove: (e) => {',
        '        progress.value = e.progress;',
        '        height.value = e.height;',
        '      },',
        '      onInteractive: (e) => {',
        '        progress.value = e.progress;',
        '        height.value = e.height;',
        '      },',
        '      onEnd: (e) => {',
        '        isClosed.value = e.height === 0 ? 1 : 0;',
        '        height.value = e.height;',
        '        progress.value = e.progress;',
        '      },',
        '    },',
        '    [],',
        '  );',
        '  return { height, progress, heightWhenOpened, isClosed };',
        '};',
        'export const useTranslateAnimation = () => {',
        '  const padding = useSharedValue(0);',
        '  const translate = useSharedValue(0);',
        '  useKeyboardHandler(',
        '    {',
        '      onStart: (e) => {',
        '        if (e.height === 0) padding.value = 0;',
        '        translate.value = e.progress;',
        '      },',
        '      onMove: (e) => {',
        '        translate.value = e.progress;',
        '      },',
        '      onInteractive: (e) => {',
        '        padding.value = 0;',
        '        translate.value = e.progress;',
        '      },',
        '      onEnd: (e) => {',
        '        padding.value = e.progress;',
        '        translate.value = e.progress;',
        '      },',
        '    },',
        '    [],',
        '  );',
        '  return { translate, padding };',
        '};',
      ].join('\n'),
    };

    const { outDir } = portSource(
      'svelte-kav-handler-box',
      files,
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(outDir, PORT_TARGET.svelte)).toEqual([]);

    const port = (await import(
      /* @vite-ignore */ join(outDir, 'index.ts')
    )) as {
      emit: (name: IEventName, e: IKeyboardEvent) => void;
      useKeyboardAnimation: () => {
        readonly current: {
          height: { value: number };
          progress: { value: number };
          heightWhenOpened: { value: number };
          isClosed: { value: number };
        };
      };
    };
    const { default: probe } = await import(/* @vite-ignore */ probeFile);
    const captured: Array<{
      readonly current: {
        height: { value: number };
        progress: { value: number };
        heightWhenOpened: { value: number };
        isClosed: { value: number };
      };
    }> = [];
    mount(ROOT_TAG, probe, {
      hook: port.useKeyboardAnimation,
      expose: (result: (typeof captured)[number]) => void captured.push(result),
    });
    await tick();

    const anim = captured[0].current;
    port.emit('onStart', { height: 300, progress: 0 });
    expect(anim.isClosed.value).toBe(0);
    expect(anim.heightWhenOpened.value).toBe(300);
    port.emit('onMove', { height: 150, progress: 0.5 });
    expect(anim.height.value).toBe(150);
    expect(anim.progress.value).toBe(0.5);
    port.emit('onEnd', { height: 0, progress: 0 });
    expect(anim.isClosed.value).toBe(1);
    expect(anim.height.value).toBe(0);
  });

  it('keeps a getter box when an object literal mixes reactive data with callbacks', async () => {
    const files = {
      'index.ts': [
        "export { setFlag, readSeen } from './consumer';",
        "export { useMixed } from './mixed';",
      ].join('\n'),
      'consumer.ts': [
        "import { useEffect, useState } from 'react';",
        'let latest: { active: boolean; onPing: () => void } | null = null;',
        'const listeners = new Set<(next: boolean) => void>();',
        'export const setFlag = (next: boolean): void => listeners.forEach(fn => fn(next));',
        'export const readSeen = (): boolean | undefined => latest?.active;',
        'export function useRegister(cfg: { active: boolean; onPing: () => void }): void {',
        '  useEffect(() => {',
        '    latest = cfg;',
        '    return () => { if (latest === cfg) latest = null; };',
        '  }, [cfg]);',
        '}',
        'export function useFlag(): boolean {',
        '  const [flag, setState] = useState(false);',
        '  useEffect(() => {',
        '    const listener = (next: boolean) => setState(next);',
        '    listeners.add(listener);',
        '    return () => { listeners.delete(listener); };',
        '  }, []);',
        '  return flag;',
        '}',
      ].join('\n'),
      'mixed.ts': [
        "import { useFlag, useRegister } from './consumer';",
        'export function useMixed(): void {',
        '  const active = useFlag();',
        '  useRegister({ active, onPing: () => undefined });',
        '}',
      ].join('\n'),
    };

    const { outDir } = portSource(
      'svelte-mixed-object-box',
      files,
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(outDir, PORT_TARGET.svelte)).toEqual([]);

    const port = (await import(
      /* @vite-ignore */ join(outDir, 'index.ts')
    )) as {
      setFlag: (next: boolean) => void;
      readSeen: () => boolean | undefined;
      useMixed: () => void;
    };
    const { default: probe } = await import(/* @vite-ignore */ probeFile);
    mount(ROOT_TAG, probe, {
      hook: port.useMixed,
      expose: () => undefined,
    });
    await tick();

    expect(port.readSeen()).toBe(false);
    port.setFlag(true);
    await tick();
    expect(port.readSeen()).toBe(true);
  });
});
