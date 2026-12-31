// As the gradients of `react-native-svg`: a parent reads the props of the elements under it
import { createComponent } from 'solid-js';
import type { Component, JSX } from 'solid-js';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { CHILD_READS } from '../port/child-reads.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

// The real one boots react-native; the spec only has to name its view
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const ROOT_TAG = 90_812;
const fabric = installRecordingFabric();
const ported = portSource('child-reads-solid', CHILD_READS, PORT_TARGET.solid);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const offsetsOf = (testID: string) =>
  fabric.find(node => node.props.testID === testID)?.props.offsets;

type IPort = {
  Gradient: Component<Record<string, unknown>>;
  Mark: Component<Record<string, unknown>>;
};
const loadPort = (): Promise<IPort> =>
  import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));

describe('child props read in a solid port', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('is ported and passes tsc', () => {
    expect(statusOf(ported, 'readStops')).toBe('ported');
    expect(statusOf(ported, 'Gradient')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('reads the props of every element of the children, in the order written', async () => {
    const { Gradient, Mark } = await loadPort();
    const stops = (): JSX.Element => [
      createComponent(Mark, { stepOffset: 1 }),
      createComponent(Mark, { stepOffset: 2 }),
      createComponent(Mark, {}),
    ];
    mount(ROOT_TAG, () =>
      createComponent(Gradient, {
        testID: 'gradient',
        get children() {
          return stops();
        },
      }),
    );
    await tick();

    expect(offsetsOf('gradient')).toEqual([1, 2, 0]);
  });

  it('reads nothing where no element is written', async () => {
    const { Gradient } = await loadPort();
    mount(ROOT_TAG, () => createComponent(Gradient, { testID: 'bare' }));
    await tick();

    expect(offsetsOf('bare')).toEqual([]);
  });
});
