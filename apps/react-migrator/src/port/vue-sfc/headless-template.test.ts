import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { h, nextTick } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import { portSource } from '../rules-harness';

const ROOT_TAG = 90_831;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

it('runs a headless component without emitting a template', async () => {
  const ported = portSource('vue-sfc-headless-template', {
    'index.tsx': `
      import { useEffect } from 'react';
      import { View } from 'react-native';

      export function Watch({ onStart }: { onStart: () => void }) {
        useEffect(() => onStart(), [onStart]);
        return null;
      }

      export function Visible() {
        return <View testID="visible" />;
      }
    `,
  });
  const headless = readFileSync(join(ported.outDir, 'Watch.vue'), 'utf8');
  expect(headless).not.toContain('<template>');
  const visible = readFileSync(join(ported.outDir, 'Visible.vue'), 'utf8');
  expect(visible).toContain('<template>');

  const port: { Watch: Component } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  let starts = 0;
  const onStart = (): void => {
    starts++;
  };
  fabric.reset();
  mount(ROOT_TAG, { render: (): VNode => h(port.Watch, { onStart }) });
  try {
    await nextTick();
    expect(starts).toBe(1);
    expect(live.serialize(live.appRoot())).toBe('#surface');
  } finally {
    unmount(ROOT_TAG);
  }
});
