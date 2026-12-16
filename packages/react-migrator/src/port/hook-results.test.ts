// A custom hook's result taken apart as `[a, b]` is still read over time, as the whole result is
import { join } from 'node:path';
import '../slow-compile.fixture';
import { defineComponent, effectScope, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const COUNTER = [
  "import { useState } from 'react';",
  'export function useCounter(start: number): [number, () => void] {',
  '  const [count, setCount] = useState(start);',
  '  return [count, () => setCount(count + 1)];',
  '}',
  'export function useLabel(start: number): [string, () => void] {',
  '  const [count, bump] = useCounter(start);',
  "  const [prefix] = useState('n=');",
  '  return [`${prefix}${count}`, bump];',
  '}',
].join('\n');

// The result is narrowed, then read again inside a closure, which React's const local survives
const NARROWED = [
  "import { useEffect, useState } from 'react';",
  "type IResult = { type: 'success'; code: string } | { type: 'cancel' } | null;",
  'function useResult(): [IResult] {',
  '  const [result] = useState<IResult>(null);',
  '  return [result];',
  '}',
  'export function useCode(): [string] {',
  '  const [result] = useResult();',
  "  const [code, setCode] = useState('');",
  '  useEffect(() => {',
  "    if (result?.type === 'success') {",
  '      Promise.resolve().then(() => setCode(result.code));',
  '    }',
  '  }, [result]);',
  '  return [code];',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe.each(TARGETS)('a destructured hook result ported to %s', target => {
  it('ports and typechecks', () => {
    const ported = portSource(
      `hook-results/${target}`,
      { 'index.ts': COUNTER },
      target,
    );

    expect(statusOf(ported, 'useLabel')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('keeps what a check narrowed when a closure reads it again', () => {
    const ported = portSource(
      `hook-results/narrowed/${target}`,
      { 'index.ts': NARROWED },
      target,
    );

    expect(statusOf(ported, 'useCode')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

// The shape a web view takes its state and handlers in
const LOGIC = [
  "import { useCallback, useState } from 'react';",
  'export function useLogic({ start }: { start: boolean }) {',
  "  const [viewState, setViewState] = useState<'IDLE' | 'LOADING'>(start ? 'LOADING' : 'IDLE');",
  "  const onLoadingFinish = useCallback(() => setViewState('IDLE'), []);",
  '  return { viewState, setViewState, onLoadingFinish };',
  '}',
  'export function useBusy(start: boolean): [boolean, () => void] {',
  '  const { viewState, onLoadingFinish: finish } = useLogic({ start });',
  "  return [viewState === 'LOADING', finish];",
  '}',
].join('\n');

const BOX = [
  "import { View } from 'react-native';",
  "import { useLogic } from './logic';",
  'export function Box({ start }: { start: boolean }) {',
  '  const { viewState, onLoadingFinish } = useLogic({ start });',
  '  return <View testID={viewState} onLayout={onLoadingFinish} />;',
  '}',
].join('\n');

// The tuple form of the same component, and one reading the member in its script too
const TUPLE_BOX = [
  "import { View } from 'react-native';",
  "import { usePair } from './pair';",
  'export function Box() {',
  '  const [label, bump] = usePair();',
  '  const press = () => bump(label);',
  '  return <View testID={label} onLayout={press} />;',
  '}',
].join('\n');

const PAIR = [
  'export function usePair(): [string, (next: string) => void] {',
  "  return ['a', () => {}];",
  '}',
].join('\n');

const REST = [
  "import { View } from 'react-native';",
  "import { useLogic } from './logic';",
  'export function Box() {',
  '  const { viewState, ...others } = useLogic({ start: !0 });',
  '  return <View testID={viewState} accessibilityHint={typeof others} />;',
  '}',
].join('\n');

describe.each(TARGETS)(
  'a hook result taken apart by name, ported to %s',
  target => {
    it('ports and typechecks', () => {
      const ported = portSource(
        `hook-results/named/${target}`,
        { 'index.ts': LOGIC },
        target,
      );

      expect(statusOf(ported, 'useBusy')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

describe.each(TARGETS.slice(0, -1))(
  'a component taking a result by name, in %s',
  target => {
    it('ports and typechecks', () => {
      const files = { 'logic.ts': LOGIC, 'index.tsx': BOX };
      const ported = portSource(`hook-results/box/${target}`, files, target);

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports the tuple form too', () => {
      const files = { 'pair.ts': PAIR, 'index.tsx': TUPLE_BOX };
      const ported = portSource(
        `hook-results/tuple-box/${target}`,
        files,
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('refuses a rest, which no member of the result stands for', () => {
      const files = { 'logic.ts': LOGIC, 'index.tsx': REST };
      const ported = portSource(`hook-results/rest/${target}`, files, target);

      expect(statusOf(ported, 'Box')).toContain(
        'result with a rest or nested name',
      );
    });
  },
);

describe('a hook result taken apart by name, in a Vue port', () => {
  it('follows the state the hook changes', async () => {
    const ported = portSource('hook-results/named-run', { 'index.ts': LOGIC });
    const port: {
      useBusy: (start: boolean) => { value: [boolean, () => void] };
    } = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));

    const busy = effectScope().run(() => port.useBusy(true));
    const before = busy?.value[0];
    busy?.value[1]();

    expect([before, busy?.value[0]]).toEqual([true, false]);
  });
});

const ROOT_TAG = 90_650;
const boxFiles = { 'logic.ts': LOGIC, 'index.tsx': BOX };
const box = portSource('hook-results/box-run', boxFiles);
const boxPort: { Box: Component } = await import(
  /* @vite-ignore */ join(box.outDir, 'index.ts')
);
const host = installRecordingFabric();

// The template reads each member by name, the handler among them
describe('a component taking a result by name, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws the state, and its handler changes it', async () => {
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(boxPort.Box, { start: true }) }),
    );
    await nextTick();
    const view = host.find(node => node.props.testID === 'LOADING');

    host.fireEvent(Object(view?.instanceHandle), 'topLayout', {});
    await nextTick();

    expect(
      view && host.find(node => node.handle === view.handle)?.props.testID,
    ).toBe('IDLE');
  });
});

describe('a destructured hook result in a Vue port', () => {
  it('follows the hook it came from, and hands its function on as it is', async () => {
    const ported = portSource('hook-results/vue-run', { 'index.ts': COUNTER });
    const port: {
      useLabel: (start: number) => { value: [string, () => void] };
    } = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));

    const label = effectScope().run(() => port.useLabel(1));
    const before = label?.value[0];
    label?.value[1]();

    expect([before, label?.value[0]]).toEqual(['n=1', 'n=2']);
  });
});
