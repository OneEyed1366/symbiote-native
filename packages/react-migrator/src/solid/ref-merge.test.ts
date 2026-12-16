// A Solid parent's `ref` and the component's own box are filled with one node
import { createComponent } from 'solid-js';
import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { MERGED_REF } from '../port/ref-merge.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_781;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe('merged refs, in a Solid port', () => {
  it('give the component and its parent the same node', async () => {
    const ported = portSource('ref-merge-solid', MERGED_REF, PORT_TARGET.solid);
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
    const port: {
      Box: (props: {
        label: string;
        ref: (node: ISymbioteNode) => void;
      }) => JSX.Element;
    } = await import(/* @vite-ignore */ join(ported.outDir, 'index.tsx'));
    const taken: ISymbioteNode[] = [];

    mount(ROOT_TAG, () =>
      createComponent(port.Box, { label: 'hi', ref: node => taken.push(node) }),
    );
    await tick();
    taken[0]?.setNativeProps({ testID: 'parent' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'parent',
    );
    unmount(ROOT_TAG);

    expect(marked.map(node => [node.viewName, node.props.nativeID])).toEqual([
      ['RCTText', 'own'],
    ]);
  });
});
