import { join } from 'node:path';
import { createComponent } from 'solid-js';
import { mount, unmount } from '@symbiote-native/solid';
import { Platform, StyleSheet } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, onTestFinished, vi } from 'vitest';
import '../slow-compile.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('keeps the iOS drawer fallback and rejects imperative drawer methods', async () => {
  const port = portSource(
    'solid-drawer-fallback',
    {
      'index.tsx': `
        import type { DrawerLayoutAndroid } from 'react-native';
        let NativeDrawer: typeof DrawerLayoutAndroid | undefined;
        export function Drawer(props: object) {
          if (!NativeDrawer) NativeDrawer = require('react-native').DrawerLayoutAndroid;
          return <NativeDrawer {...props} />;
        }
      `,
    },
    PORT_TARGET.solid,
  );
  const { DrawerLayout } = await import(
    /* @vite-ignore */ join(port.outDir, 'drawer-layout.ts')
  );
  const fabric = installRecordingFabric();
  const previous = Object.getOwnPropertyDescriptor(Platform, 'OS');
  onTestFinished(() => {
    if (previous) Object.defineProperty(Platform, 'OS', previous);
  });
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });

  const received: unknown[] = [];
  const root = 91_612;
  try {
    mount(root, () =>
      createComponent(DrawerLayout, {
        style: { marginTop: 12 },
        ref: (value: unknown) => received.push(value),
      }),
    );
    await vi.waitFor(() => expect(received.length).toBeGreaterThan(0));
    const fallback = fabric.find(
      node => StyleSheet.flatten(node.props.style)?.marginTop === 12,
    );
    expect(
      fabric.find(node => node.viewName === 'AndroidDrawerLayout'),
    ).toBeUndefined();
    expect(StyleSheet.flatten(fallback?.props.style)).toMatchObject({
      alignSelf: 'flex-start',
      borderColor: 'red',
      borderWidth: 1,
      marginTop: 12,
    });
    const instance = received.at(-1);
    if (!instance || typeof instance !== 'object') {
      throw new Error('Missing drawer fallback ref');
    }
    const methods = [
      'openDrawer',
      'closeDrawer',
      'blur',
      'focus',
      'measure',
      'measureInWindow',
      'measureLayout',
      'setNativeProps',
    ];
    for (const name of methods) {
      expect(() =>
        Reflect.apply(Reflect.get(instance, name), instance, []),
      ).toThrow('DrawerLayoutAndroid is only available on Android');
    }
    unmount(root);
    await vi.waitFor(() => expect(received.at(-1)).toBeNull());
  } finally {
    unmount(root);
  }
});
