import { h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../../slow-compile.fixture';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_TAG = 90_951;
const fabric = installRecordingFabric();

afterEach(() => unmount(ROOT_TAG));

it('renders the default icon only for a button without a slot', async () => {
  const ported = portSource(
    'vue-slot-fallback',
    {
      'index.tsx': `
        import * as React from 'react';
        import { View } from 'react-native';
        const Icon = ({ name }: { name: string }) => <View testID={name} />;
        export const Button = ({ icon: Tag = Icon, name, children: content }: {
          icon?: React.ComponentType<{ name: string }>;
          name: string;
          children?: React.ReactNode;
        }) => <View>{content ?? <Tag name={name} />}</View>;
      `,
    },
    PORT_TARGET.vueSfc,
  );
  const port: { Button: Component } = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.ts')
  );
  fabric.reset();
  mount(ROOT_TAG, () =>
    h('view', null, [
      h(port.Button, { name: 'fallback' }),
      h(port.Button, { name: 'hidden' }, () => h('view', { testID: 'given' })),
    ]),
  );
  await nextTick();
  const shown = (id: string) => fabric.find(node => node.props.testID === id);
  expect(shown('fallback')).toBeDefined();
  expect(shown('given')).toBeDefined();
  expect(shown('hidden')).toBeUndefined();
});

it('uses the supplied label then the default text when children are absent', async () => {
  const ported = portSource(
    'vue-slot-fallback-text',
    {
      'index.tsx': `
        import * as React from 'react';
        import { Text } from 'react-native';
        export const Done = ({ children, text }: {
          children?: React.ReactNode;
          text?: string;
        }) => <Text>{children ?? text ?? "Done"}</Text>;
      `,
    },
    PORT_TARGET.vueSfc,
  );
  const port: { Done: Component } = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.ts')
  );
  fabric.reset();
  mount(ROOT_TAG, () =>
    h('view', null, [
      h(port.Done),
      h(port.Done, { text: 'Save' }),
      h(port.Done, { text: 'hidden' }, () => 'Close'),
    ]),
  );
  await nextTick();
  const shown = (text: string) => fabric.find(node => node.props.text === text);
  expect(shown('Done')).toBeDefined();
  expect(shown('Save')).toBeDefined();
  expect(shown('Close')).toBeDefined();
  expect(shown('hidden')).toBeUndefined();
});
