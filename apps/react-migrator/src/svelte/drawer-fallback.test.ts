import { join } from 'node:path';
import { flushSync } from 'svelte';
import { Platform, StyleSheet } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, onTestFinished, vi } from 'vitest';
import '../slow-compile.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('keeps the iOS fallback and rejects drawer and native instance methods', async () => {
  const port = portSource(
    'svelte-drawer-fallback',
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
    PORT_TARGET.svelte,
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
  const receive = vi.fn();
  const root = 91_338;
  try {
    mount(root, DrawerLayout, { ref: receive, style: { marginTop: 12 } });
    flushSync();
    const instance = receive.mock.calls.at(-1)?.[0];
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
    for (const name of [
      'openDrawer',
      'closeDrawer',
      'blur',
      'focus',
      'measure',
      'measureInWindow',
      'measureLayout',
      'setNativeProps',
    ]) {
      expect(() =>
        Reflect.apply(Reflect.get(instance, name), instance, []),
      ).toThrow('DrawerLayoutAndroid is only available on Android');
    }
    unmount(root);
    flushSync();
    expect(receive.mock.calls.at(-1)?.[0]).toBeNull();
  } finally {
    unmount(root);
  }
});
