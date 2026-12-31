import {
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from '@vue/runtime-core';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { expect, it } from 'vitest';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = `
import { View } from 'react-native';
type Props = { active: boolean; first: () => void; second: () => void };
export function Probe({ active, first, second }: Props) {
  return <View testID="probe" onLayout={active ? first : second} />;
}`;

it('dispatches layout to the handler selected by the current Vue SFC props', async () => {
  const run = portSource(
    'conditional-handler',
    { 'index.tsx': source },
    PORT_TARGET.vueSfc,
  );
  const { Probe }: { Probe: Component } = await import(
    /* @vite-ignore */ `${run.outDir}/index.ts`
  );
  const fabric = installRecordingFabric();
  const root = 91_820;
  const active = ref(true);
  const calls: string[] = [];
  mount(
    root,
    defineComponent({
      render: () =>
        h(Probe, {
          active: active.value,
          first: () => calls.push('first'),
          second: () => calls.push('second'),
        }),
    }),
  );
  try {
    await nextTick();
    const view = fabric.find(node => node.props.testID === 'probe');
    if (!view) throw new Error('Missing layout probe');
    fabric.fireEvent(Object(view.instanceHandle), 'topLayout', {});
    active.value = false;
    await nextTick();
    fabric.fireEvent(Object(view.instanceHandle), 'topLayout', {});
    expect(calls).toEqual(['first', 'second']);
  } finally {
    unmount(root);
  }
});
