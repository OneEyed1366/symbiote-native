// A render that returns from several places draws the branch React would
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const component = (...body: string[]): string =>
  [
    "import { View } from 'react-native';",
    'export function Box({ mode }: { mode?: string }) {',
    ...body,
    '}',
  ].join('\n');

const CHAIN = component(
  "  if (mode === 'first') {",
  '    return <View testID="first" />;',
  "  } else if (mode === 'none') {",
  '    return null;',
  '  } else {',
  '    return <View testID="rest" />;',
  '  }',
);

// The last branch reads what the guard has ruled out
const GUARD = component(
  '  if (!mode) return <View testID="empty" />;',
  '  return <View testID={mode.toUpperCase()} />;',
);

const GATED = component(
  '  if (!mode) return null;',
  '  return <View testID="gated" />;',
);

const DECLARED_BETWEEN = component(
  '  if (!mode) return null;',
  '  const loud = mode.toUpperCase();',
  '  return <View testID={loud} />;',
);

// A call for its effect cannot move above the guard, nor be made lazy
const BUSY_BETWEEN = component(
  '  if (!mode) return null;',
  '  globalThis.queueMicrotask(() => {});',
  '  return <View testID={mode} />;',
);

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)(
  'a render with several returns, in a %s port',
  target => {
    it.each([
      ['chain', CHAIN],
      ['guard', GUARD],
      ['gate', GATED],
      ['declaration', DECLARED_BETWEEN],
    ])('ports a %s and passes tsc', (label, source) => {
      const ported = portSource(
        `early-${label}-${target}`,
        { 'index.tsx': source },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('is refused where a statement stands between the returns', () => {
      const files = { 'index.tsx': BUSY_BETWEEN };
      const ported = portSource(`early-busy-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toContain('more than one return');
    });
  },
);

const ROOT_TAG = 90_690;
const run = portSource('early-run', { 'index.tsx': CHAIN }, PORT_TARGET.vueSfc);
const port: { Box: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();

describe('a render with several returns, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws the branch of the current prop, and no other', async () => {
    const mode = ref('first');
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Box, { mode: mode.value }) }),
    );
    await nextTick();
    const has = (testID: string): boolean =>
      fabric.find(node => node.props.testID === testID) !== undefined;

    expect([has('first'), has('rest')]).toEqual([true, false]);

    mode.value = 'other';
    await nextTick();

    expect(has('rest')).toBe(true);
  });
});
