// A hook that notices a changed value during render, called on a line of its own
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// The shape a web view warns about the props it reads once
const SOURCE = [
  "import { useRef } from 'react';",
  "import { View } from 'react-native';",
  'const useWarnIfChanges = <T extends unknown>(value: T, name: string) => {',
  '  const ref = useRef(value);',
  '  if (ref.current !== value) {',
  '    console.warn(`${name} changed`);',
  '    ref.current = value;',
  '  }',
  '};',
  'export function Box({ label }: { label: string }) {',
  "  useWarnIfChanges(label, 'label');",
  '  return <View testID={label} />;',
  '}',
].join('\n');

const FILES = { 'index.tsx': SOURCE };
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)('a render-time change check, in a %s port', target => {
  it('ports with its caller, and passes tsc', () => {
    const ported = portSource(`render-checks-${target}`, FILES, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const ROOT_TAG = 90_660;
const run = portSource('render-checks-run', FILES, PORT_TARGET.vueSfc);
const port: { Box: Component } = await import(
  /* @vite-ignore */ join(run.outDir, 'index.ts')
);
installRecordingFabric();

describe('a render-time change check, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('stays quiet at mount and speaks once when the value changes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const label = ref('first');

    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Box, { label: label.value }) }),
    );
    await nextTick();
    const atMount = warn.mock.calls.length;
    label.value = 'second';
    await nextTick();
    await nextTick();

    expect([atMount, warn.mock.calls]).toEqual([0, [['label changed']]]);
    warn.mockRestore();
  });
});
