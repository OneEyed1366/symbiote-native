import { join } from 'node:path';
import type { Component } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { KEYED_PAGES } from '../port/keyed-content.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('moves keyed native children rather than reassigning their props by position', async () => {
  const target = PORT_TARGET.svelte;
  const ported = portSource(
    'svelte-keyed-content',
    { 'index.tsx': KEYED_PAGES },
    target,
  );
  expect(typecheckPort(ported.outDir, target).join('\n')).toBe('');
  const { Pages }: { Pages: Component } = await import(
    /* @vite-ignore */ join(ported.outDir, ported.entryOut)
  );
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const rootTag = 90_825;
  const pages = () =>
    live.findLive(live.appRoot(), node => node.props.testID === 'pages')
      ?.children;
  const reversed = fromStore(writable(false));
  try {
    mount(rootTag, Pages, {
      get isReversed() {
        return reversed.current;
      },
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    const before = pages();
    expect(before?.map(node => node.props.testID)).toEqual(['first', 'second']);
    reversed.current = true;
    await new Promise(resolve => setTimeout(resolve, 0));
    const after = pages();
    expect(after?.map(node => node.props.testID)).toEqual(['second', 'first']);
    expect(after?.[0]?.handle).toBe(before?.[1]?.handle);
    expect(after?.[1]?.handle).toBe(before?.[0]?.handle);
  } finally {
    unmount(rootTag);
  }
});
