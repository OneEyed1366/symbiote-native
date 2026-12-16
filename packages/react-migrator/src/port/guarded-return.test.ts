// A render that gives up early keeps the steps behind its guard from running
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const GUARDED = [
  "import { View } from 'react-native';",
  'type IProps = { source?: { uri: string } };',
  'export const Box = ({ source }: IProps) => {',
  '  if (source == null) {',
  "    console.warn('Box needs `source`');",
  '    return null;',
  '  }',
  '  const name = source.uri.toUpperCase();',
  '  const label = `${name}!`;',
  '  return <View testID="guarded" accessibilityLabel={label} />;',
  '};',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)(
  'a guard that logs, with steps behind it, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `guarded-${target}`,
        { 'index.tsx': GUARDED },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const OPTIONAL_RESULT = `
  import { View } from 'react-native';
  function parse(source: string) { return source ? { testID: source } : undefined; }
  type IProps = { source?: string; enabled: boolean };
  export function Preview({ source, enabled }: IProps) {
    if (source == null) return null;
    const data = parse(source);
    const label = enabled && data.testID ? 'active' : 'idle';
    return <View {...data} accessibilityLabel={label} />;
  }
`;

it.each([...TARGETS, PORT_TARGET.angular])(
  'narrows a guarded result only for its required read in %s',
  target => {
    const result = portSource(
      `guarded-read-${target}`,
      { 'index.tsx': OPTIONAL_RESULT },
      target,
    );
    expect(statusOf(result, 'Preview')).toBe('ported');
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  },
);

const fabric = installRecordingFabric();
const ported = portSource(
  'guarded-run',
  { 'index.tsx': GUARDED },
  PORT_TARGET.vueSfc,
);
const loaded: { Box: Component } = await import(
  /* @vite-ignore */ `${ported.outDir}/index.ts`
);

const ROOT_TAG = 90_760;
const drawn = (label: string) =>
  fabric.find(node => node.props.accessibilityLabel === label);

describe('a guarded vue port at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('spreads an absent result but throws on the first required read', async () => {
    const result = portSource(
      'guarded-read-run',
      { 'index.tsx': OPTIONAL_RESULT },
      PORT_TARGET.vueSfc,
    );
    const { Preview }: { Preview: Component } = await import(
      /* @vite-ignore */ `${result.outDir}/index.ts`
    );
    const enabled = ref(false);
    const errors: unknown[] = [];
    mount(
      ROOT_TAG,
      defineComponent({
        render: () => h(Preview, { source: '', enabled: enabled.value }),
        errorCaptured(error) {
          errors.push(error);
          return false;
        },
      }),
    );
    await nextTick();
    expect(errors).toEqual([]);
    expect(drawn('idle')).toBeDefined();
    enabled.value = true;
    await nextTick();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(TypeError);
  });

  it('warns and draws nothing until the value arrives, then draws what is behind it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const source = ref<{ uri: string }>();
    const render = () => h(loaded.Box, { source: source.value });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(warn).toHaveBeenCalledWith('Box needs `source`');
    expect(
      fabric.find(node => node.props.testID === 'guarded'),
    ).toBeUndefined();

    source.value = { uri: 'a' };
    await nextTick();

    expect(drawn('A!')).toBeDefined();
    warn.mockRestore();
  });
});
