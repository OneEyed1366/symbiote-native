import { h, nextTick, ref, type Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('calls the long-press handler that was present when the gesture began', async () => {
  const port = portSource(
    'guarded-long-press/vue-tsx',
    {
      'index.tsx': `
      import { useCallback } from 'react';
      import { View } from 'react-native';
      export const pending: (() => void)[] = [];
      type Props = { onLongPress?: () => void };
      export function Button({ onLongPress }: Props) {
        const start = useCallback(() => {
          if (onLongPress) pending.push(() => onLongPress());
        }, [onLongPress]);
        return <View testID="button" onLayout={start} />;
      }`,
    },
    PORT_TARGET.vueTsx,
  );
  expect(statusOf(port, 'Button')).toBe('ported');
  const { Button, pending }: { Button: Component; pending: (() => void)[] } =
    await import(/* @vite-ignore */ `${port.outDir}/index.tsx`);
  const fabric = installRecordingFabric();
  const first = vi.fn();
  const second = vi.fn();
  const current = ref(first);
  const root = 91_130;
  try {
    mount(root, { render: () => h(Button, { onLongPress: current.value }) });
    await nextTick();
    const start = () =>
      fabric.fireEvent(
        Object(
          fabric.find(node => node.props.testID === 'button')?.instanceHandle,
        ),
        'topLayout',
        {},
      );
    start();
    current.value = second;
    await nextTick();
    start();
    expect(pending).toHaveLength(2);
    pending[0]();
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    pending[1]();
    expect(second).toHaveBeenCalledOnce();
  } finally {
    unmount(root);
  }
  expect(typecheckPort(port.outDir, PORT_TARGET.vueTsx)).toEqual([]);
});
