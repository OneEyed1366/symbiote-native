// As React's, a ported effect runs once the engine has committed what it writes to
import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { NATIVE_WRITES } from '../port/effect-timing.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_791;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const propsOf = (testID: string) =>
  live.findLive(live.appRoot(), node => node.props.testID === testID)?.props;

describe('a native write of an effect, in a Solid port', () => {
  it('reaches the node on mount and after the state that brings one in', async () => {
    const ported = portSource(
      'effect-timing-solid',
      NATIVE_WRITES,
      PORT_TARGET.solid,
    );
    const port: { Box: () => JSX.Element } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.tsx')
    );

    mount(ROOT_TAG, port.Box);
    await tick();
    const mounted = propsOf('outer')?.nativeID;
    const outer = fabric.find(node => node.props.testID === 'outer');
    fabric.fireEvent(Object(outer?.instanceHandle), 'topLayout', {});
    await tick();
    const late = propsOf('late');
    unmount(ROOT_TAG);

    expect([mounted, late?.nativeID, late?.accessibilityHint]).toEqual([
      'mounted',
      'shown',
      'every',
    ]);
  });
});
