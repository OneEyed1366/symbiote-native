import { join } from 'node:path';
import { createComponent, createSignal } from 'solid-js';
import type { Component } from 'solid-js';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';
import { KEYED_PAGES } from '../port/keyed-content.fixture';

it('moves already mounted native children when their keys change order', async () => {
  const ported = portSource(
    'solid-keyed-content',
    { 'index.tsx': KEYED_PAGES },
    PORT_TARGET.solid,
  );
  expect(statusOf(ported, 'Pages')).toBe('ported');
  expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  const { Pages }: { Pages: Component<{ isReversed: boolean }> } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const rootTag = 90_824;
  const pages = () =>
    live.findLive(live.appRoot(), node => node.props.testID === 'pages')
      ?.children;
  const [isReversed, setReversed] = createSignal(false);
  try {
    mount(rootTag, () =>
      createComponent(Pages, {
        get isReversed() {
          return isReversed();
        },
      }),
    );
    await new Promise(resolve => setTimeout(resolve, 0));
    const before = pages();
    expect(before?.map(node => node.props.testID)).toEqual(['first', 'second']);
    setReversed(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    const after = pages();
    expect(after?.map(node => node.props.testID)).toEqual(['second', 'first']);
    expect(after?.[0]?.handle).toBe(before?.[1]?.handle);
    expect(after?.[1]?.handle).toBe(before?.[0]?.handle);
  } finally {
    unmount(rootTag);
  }
});
