import { h, nextTick, ref, type Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
  import type { ReactNode } from 'react';
  import { View } from 'react-native';
  type Props = { active: boolean; children?: ReactNode | ((state: {pressed: boolean}) => ReactNode) };
  export function Action({ active, children }: Props) {
    const shown = typeof children === 'function' ? children({ pressed: active }) : children;
    return <View testID="button">{shown}</View>;
  }`;

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'passes current press state to the default slot in %s',
  async target => {
    const port = portSource(
      `scoped-child/${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(port, 'Action')).toBe('ported');
    const { Action }: { Action: Component } = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const live = createLiveTree(installRecordingFabric());
    const active = ref(false);
    const fixed = ref(false);
    const root = 91_128;
    try {
      mount(root, {
        render: () =>
          h(
            Action,
            { active: active.value },
            {
              default: fixed.value
                ? () => h('view', { testID: 'fixed' })
                : (state: { pressed: boolean }) =>
                    h('view', { testID: state.pressed ? 'down' : 'up' }),
            },
          ),
      });
      await nextTick();
      const button = () =>
        live.findLive(live.appRoot(), node => node.payload.testID === 'button');
      expect(button()?.children[0]?.payload.testID).toBe('up');
      active.value = true;
      await nextTick();
      expect(button()?.children[0]?.payload.testID).toBe('down');
      fixed.value = true;
      await nextTick();
      expect(button()?.children[0]?.payload.testID).toBe('fixed');
    } finally {
      unmount(root);
    }
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
