import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { PORT_TARGET, portPackage } from './port-package';
import { statusOf } from './rules-harness';

const height = { value: 0, set: vi.fn() };
const state = { value: 1, set: vi.fn() };
const register = vi.fn((handlers: { onMove: (value: number) => void }) => {
  move = handlers.onMove;
  return { context: {}, doDependenciesDiffer: () => true };
});
let move: (value: number) => void;
let eventCallback: (event: { eventName: string; value: number }) => void;
vi.mock('@symbiote-native/reanimated/vue', () => ({
  useSharedValue: vi.fn((initial: number) => (initial === 0 ? height : state)),
  useEvent: vi.fn(
    (callback: typeof eventCallback, _events: string[], rebuild?: boolean) => {
      eventCallback = callback;
      return { callback, rebuild };
    },
  ),
}));
vi.mock('keyboard-events', () => ({ register }));

const root = fileURLToPath(
  new URL('../../.ports/wave2/keyboard-check/', import.meta.url),
);
const source = [
  "import { useEvent, useSharedValue, useSharedValue as useStateValue } from 'react-native-reanimated';",
  "import { register } from 'keyboard-events';",
  'export function useHeight() { return useSharedValue(0); }',
  'function useKeyboardHandler(handlers: { onMove: (value: number) => void }) {',
  '  return register(handlers);',
  '}',
  'function useGenericKeyboardHandler(handlers: { onMove: (value: number) => void }): void {',
  '  register(handlers);',
  '}',
  'export function useKeyboardListener() {',
  '  const height = useSharedValue(0);',
  '  useGenericKeyboardHandler({ onMove: (value: number) => height.set(value) });',
  '  return height;',
  '}',
  'export function useAnimatedKeyboard() {',
  '  const height = useSharedValue(0);',
  '  const state = useStateValue(1);',
  '  useKeyboardHandler({ onMove: (value: number) => height.set(value) });',
  '  return { height, state };',
  '}',
  'export function useAnimatedKeyboardHandler(handlers: { onMove: (value: number) => void }) {',
  '  const { context, doDependenciesDiffer } = useKeyboardHandler(handlers, []);',
  '  return register({',
  '    onMove: (event: { eventName: string; value: number }) => {',
  '      if (doDependenciesDiffer()) handlers.onMove(event.value);',
  '      context.started = true;',
  '    },',
  '  });',
  '}',
  'export function useAnimatedKeyboardEvent(handlers: { onMove: (value: number) => void }) {',
  '  const { context, doDependenciesDiffer } = useKeyboardHandler(handlers);',
  '  return useEvent(',
  '    (event: { eventName: string; value: number }) => {',
  '      if (doDependenciesDiffer()) handlers.onMove(event.value);',
  '      context.started = true;',
  '    },',
  "    ['onMove'],",
  '    doDependenciesDiffer(),',
  '  );',
  '}',
].join('\n');

async function keyboard() {
  const input = join(root, 'in');
  mkdirSync(input, { recursive: true });
  writeFileSync(join(input, 'index.ts'), source);
  const ported = portPackage(input, join(root, 'out'), PORT_TARGET.vueSfc);
  expect(statusOf(ported, 'useAnimatedKeyboard')).toBe('ported');
  expect(statusOf(ported, 'useAnimatedKeyboardHandler')).toBe('ported');
  expect(statusOf(ported, 'useAnimatedKeyboardEvent')).toBe('ported');
  const port = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  return port;
}

it('creates a directly returned shared value during setup', async () => {
  const port = await keyboard();
  const { useSharedValue } = await import('@symbiote-native/reanimated/vue');
  vi.mocked(useSharedValue).mockClear();
  const result = port.useHeight();
  expect(useSharedValue).toHaveBeenCalledOnce();
  expect(result.value).toBe(height);
  expect(useSharedValue).toHaveBeenCalledOnce();
});

it.each(['useAnimatedKeyboard', 'useKeyboardListener'])(
  '%s registers once during setup and updates the shared value before the first read',
  async name => {
    const port = await keyboard();
    register.mockClear();
    height.set.mockClear();
    const result = port[name]();
    expect(register).toHaveBeenCalledOnce();
    move(240);
    expect(height.set).toHaveBeenCalledWith(240);
    expect(result.value).toBeDefined();
    expect(register).toHaveBeenCalledOnce();
  },
);

it('returns the original shared values, including an aliased import', async () => {
  const port = await keyboard();
  const result = port.useAnimatedKeyboard().value;
  expect(result.height).toBe(height);
  expect(result.state).toBe(state);
});

it('lifts a destructured result from a hoisted hook into setup', async () => {
  const port = await keyboard();
  expect(port.useAnimatedKeyboardHandler).toBeDefined();
  const result = port.useAnimatedKeyboardHandler({ onMove: () => {} });
  expect(result.value).toBeDefined();

  const { useEvent } = await import('@symbiote-native/reanimated/vue');
  vi.mocked(useEvent).mockClear();
  const onMove = vi.fn();
  const eventResult = port.useAnimatedKeyboardEvent({ onMove });
  expect(useEvent).toHaveBeenCalledOnce();
  expect(eventResult.value).toBeDefined();
  expect(useEvent).toHaveBeenCalledOnce();
  eventCallback({ eventName: 'onMove', value: 180 });
  expect(onMove).toHaveBeenCalledWith(180);
});
