// A port imports `expo-modules-core` as upstream does, and has to load where the oracle runs it
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portSource } from '../port/rules-harness';

const SOURCE = [
  "import { UnavailabilityError } from 'expo-modules-core';",
  'export function missing(): Error {',
  "  return new UnavailabilityError('expo-thing', 'getThingAsync');",
  '}',
].join('\n');

// As `expo-brightness` writes it
const ASKS_EXPO = [
  "import { createPermissionHook, PermissionStatus } from 'expo';",
  'export const read = async () => ({ status: PermissionStatus.GRANTED });',
  'export const makeHook = () => createPermissionHook({ getMethod: read, requestMethod: read });',
].join('\n');

describe('`expo` under the upstream copy', () => {
  it("loads with the library's own permission hook and statuses", async () => {
    const copy = portSource('expo-itself', { 'index.ts': ASKS_EXPO });
    const upstream: {
      read: () => Promise<{ status: string }>;
      makeHook: () => unknown;
    } = await import(/* @vite-ignore */ join(copy.outDir, '../in/index.ts'));

    expect(await upstream.read()).toEqual({ status: 'granted' });
    expect(upstream.makeHook()).toBeTypeOf('function');
  });
});

const ASKS_EXPO_GO = [
  "import { isRunningInExpoGo } from 'expo-modules-core';",
  'export const inExpoGo = (): boolean => isRunningInExpoGo();',
].join('\n');

describe('`expo-modules-core` under a port', () => {
  it('says it does not run in Expo Go, as a headless run does not', async () => {
    const ported = portSource('expo-go', { 'index.ts': ASKS_EXPO_GO });
    const port: { inExpoGo: () => boolean } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    expect(port.inExpoGo()).toBe(false);
  });

  // `expo-font` takes a server mock for its native module where `window` is undefined
  it('has a `window` by the time a port reads one, as a React Native host has', async () => {
    const ported = portSource('expo-window', {
      'index.ts': [
        "import 'expo-modules-core';",
        "export const hasWindow = typeof window !== 'undefined';",
      ].join('\n'),
    });
    const port: { hasWindow: boolean } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    expect(port.hasWindow).toBe(true);
  });

  // `expo-font` branches on `Platform.OS === 'web'`
  it('reports a phone as its `Platform`, as a headless run is one', async () => {
    const ported = portSource('expo-platform', {
      'index.ts': [
        "import { Platform } from 'expo-modules-core';",
        'export const os = Platform.OS;',
      ].join('\n'),
    });
    const port: { os: string } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    expect(port.os).toBe('ios');
  });

  // `expo-notifications` builds one at import, and its listeners hang on it
  it('has a `LegacyEventEmitter` that keeps its listeners until they are removed', async () => {
    const ported = portSource('expo-emitter', {
      'index.ts': [
        "import { LegacyEventEmitter } from 'expo-modules-core';",
        'export function run(): string[] {',
        '  const seen: string[] = [];',
        '  const emitter = new LegacyEventEmitter({});',
        "  const subscription = emitter.addListener('ping', (text: string) => seen.push(text));",
        "  emitter.emit('ping', 'one');",
        '  subscription.remove();',
        "  emitter.emit('ping', 'two');",
        '  return seen;',
        '}',
      ].join('\n'),
    });
    const port: { run: () => string[] } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    expect(port.run()).toEqual(['one']);
  });

  // A hook test of ours drives the listeners through the native module the emitter wraps
  it('has a `LegacyEventEmitter` that subscribes through the native module that has `addListener`', async () => {
    const ported = portSource('expo-emitter-module', {
      'index.ts': [
        "import { LegacyEventEmitter } from 'expo-modules-core';",
        'export function run(): string[] {',
        '  const seen: string[] = [];',
        '  const nativeModule = {',
        '    addListener: (event: string) => {',
        '      seen.push(event);',
        '      return { remove: () => undefined };',
        '    },',
        '  };',
        "  new LegacyEventEmitter(nativeModule).addListener('ping', () => undefined);",
        '  return seen;',
        '}',
      ].join('\n'),
    });
    const port: { run: () => string[] } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    expect(port.run()).toEqual(['ping']);
  });

  // `expo-crypto` extends them as it loads, before any module is asked for
  it('has the `NativeModule` and `SharedObject` classes a library extends', async () => {
    const ported = portSource('expo-classes', {
      'index.ts': [
        "import { NativeModule, SharedObject } from 'expo-modules-core';",
        'class Module extends NativeModule {}',
        'class Shared extends SharedObject {}',
        'export const made = [new Module(), new Shared()].length;',
      ].join('\n'),
    });
    const port: { made: number } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    expect(port.made).toBe(2);
  });

  it('has a `uuid` that makes version 4 identifiers', async () => {
    const ported = portSource('expo-uuid', {
      'index.ts': [
        "import { uuid } from 'expo-modules-core';",
        'export const made = (): string => uuid.v4();',
      ].join('\n'),
    });
    const port: { made: () => string } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    expect(port.made()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('raises the unavailability error upstream raises, with its code and wording', async () => {
    const ported = portSource('expo-core', { 'index.ts': SOURCE });
    const port: { missing: () => Error } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );

    const error = port.missing();

    expect(error).toMatchObject({ code: 'ERR_UNAVAILABLE' });
    expect(error.message).toContain(
      'The method or property expo-thing.getThingAsync is not available on ios',
    );
  });
});
