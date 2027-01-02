// As the gradients of `react-native-svg`: a parent reads the props of the elements under it
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { CHILD_READS } from './child-reads.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// The real one boots react-native; the spec only has to name its view
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'child props read in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(`child-reads-${target}`, CHILD_READS, target);

      expect(statusOf(ported, 'readStops')).toBe('ported');
      expect(statusOf(ported, 'Gradient')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const run = portSource('child-reads-run', CHILD_READS, PORT_TARGET.vueSfc);
const port: Record<'Gradient' | 'Mark', Component> = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();
const ROOT_TAG = 90_772;
// A removed node is still found, so each case names its own
const offsetsOf = (testID: string) =>
  fabric.find(node => node.props.testID === testID)?.props.offsets;

describe('child props read at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  // A template writes `step-offset`, and a `v-for` wraps its elements into a fragment
  it('reads every element of the slot, whatever its case or fragment', async () => {
    const stops = () => [
      h(port.Mark, { stepOffset: 1 }),
      [h(port.Mark, { 'step-offset': 2 }), h(port.Mark)],
    ];
    const render = () =>
      h(port.Gradient, { testID: 'gradient' }, { default: stops });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(offsetsOf('gradient')).toEqual([1, 2, 0]);
  });

  it('reads nothing where no element is written', async () => {
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Gradient, { testID: 'bare' }) }),
    );
    await nextTick();

    expect(offsetsOf('bare')).toEqual([]);
  });
});
