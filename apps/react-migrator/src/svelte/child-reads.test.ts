// As the gradients of `react-native-svg`: a parent reads the props of the elements under it
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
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

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/child-reads-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_814;
const fabric = installRecordingFabric();
const ported = portSource(
  'child-reads-svelte',
  CHILD_READS,
  PORT_TARGET.svelte,
);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const offsetsOf = (testID: string) =>
  fabric.find(node => node.props.testID === testID)?.props.offsets;

type IControls = {
  setFirst: (next: number) => void;
  setHasSecond: (next: boolean) => void;
};

describe('child props read in a svelte port', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('is ported and passes tsc', () => {
    expect(statusOf(ported, 'readStops')).toBe('ported');
    expect(statusOf(ported, 'Gradient')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('reads the props of every element of the children and follows updates', async () => {
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: parent } = await import(/* @vite-ignore */ PARENT_FILE);
    let controls: IControls | undefined;
    mount(ROOT_TAG, parent, {
      Gradient: port.Gradient,
      Mark: port.Mark,
      expose: (next: IControls) => {
        controls = next;
      },
    });
    await tick();

    expect(offsetsOf('gradient')).toEqual([1, 2, 0]);

    controls?.setFirst(5);
    await tick();

    expect(offsetsOf('gradient')).toEqual([5, 2, 0]);

    controls?.setHasSecond(false);
    await tick();

    expect(offsetsOf('gradient')).toEqual([5, 0]);
  });

  it('reads nothing where no element is written', async () => {
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    mount(ROOT_TAG, port.Gradient, { testID: 'bare' });
    await tick();

    expect(offsetsOf('bare')).toEqual([]);
  });
});
