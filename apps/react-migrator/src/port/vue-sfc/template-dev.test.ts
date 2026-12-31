import { h, nextTick, type Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('reads the Metro development flag in a Vue template without shadowing a local', async () => {
  const port = portSource('template-dev-flag', {
    'index.tsx': `
      import { View } from 'react-native';
      export function Debug() {
        const isDev = false;
        return <View>
          {__DEV__ ? <View testID="debug" /> : null}
          {isDev ? <View testID="local" /> : null}
        </View>;
      }`,
  });
  expect(statusOf(port, 'Debug')).toBe('ported');
  const { Debug }: { Debug: Component } = await import(
    /* @vite-ignore */ `${port.outDir}/index.ts`
  );
  const fabric = installRecordingFabric();
  const root = 91_129;
  try {
    mount(root, { render: () => h(Debug) });
    await nextTick();
    expect(fabric.find(node => node.props.testID === 'debug')).toBeDefined();
    expect(fabric.find(node => node.props.testID === 'local')).toBeUndefined();
  } finally {
    unmount(root);
  }
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
});
