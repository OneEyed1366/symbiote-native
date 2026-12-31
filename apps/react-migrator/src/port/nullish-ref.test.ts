import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import type { Component, ComponentPublicInstance } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

function source(expression: string) {
  return {
    'index.tsx': [
      "import { View } from 'react-native';",
      'export type IProps = { ref?: React.Ref<View>; testID?: string };',
      'export function Box(props: IProps) {',
      '  const { ref, ...rest } = props;',
      `  return <View {...rest} ref={${expression}} />;`,
      '}',
    ].join('\n'),
  };
}

it.each([
  [PORT_TARGET.vueSfc, 'Box.vue'],
  [PORT_TARGET.vueTsx, 'index.tsx'],
  [PORT_TARGET.solid, 'index.tsx'],
  [PORT_TARGET.svelte, 'Box.svelte'],
  [PORT_TARGET.angular, 'index.ts'],
] as const)('forwards ref ?? null like a direct ref in %s', (target, file) => {
  const direct = portSource(`direct-ref-${target}`, source('ref'), target);
  const port = portSource(
    `nullable-ref-${target}`,
    source('ref ?? null'),
    target,
  );
  expect(statusOf(direct, 'Box')).toBe('ported');
  expect(statusOf(port, 'Box')).toBe('ported');
  expect(readFileSync(join(port.outDir, file), 'utf8')).toBe(
    readFileSync(join(direct.outDir, file), 'utf8'),
  );
});

it('keeps refusing a fallback that could attach another ref', () => {
  const port = portSource(
    'fallback-ref',
    source('ref ?? other'),
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(port, 'Box')).toBe('a ref other than the forwarded one');
});

installRecordingFabric();
it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'attaches and clears the forwarded root in %s',
  async target => {
    const port = portSource(
      `live-ref/${target}`,
      source('ref ?? null'),
      target,
    );
    expect(statusOf(port, 'Box')).toBe('ported');
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const { Box }: { Box: Component } = await import(
      /* @vite-ignore */ `${port.outDir}/${entry}`
    );
    const ref = shallowRef<ComponentPublicInstance | null>(null);
    const render = () => h(Box, { ref, testID: 'button' });
    const root = 90_730;
    mount(root, defineComponent({ render }));
    try {
      await nextTick();
      expect(ref.value?.$el).toBeTruthy();
    } finally {
      unmount(root);
    }
    expect(ref.value).toBeNull();
  },
);
