// A Svelte component reads the props of its children as data, as `Children.toArray` does in React
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import {
  CHILD_LABELS,
  STATIC_CHILD_LABELS,
} from '../port/component-children.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_815;
const fabric = installRecordingFabric();
const ported = portSource(
  'child-registry-svelte',
  CHILD_LABELS,
  PORT_TARGET.svelte,
);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const labelOfList = () =>
  fabric.find(node => node.props.testID === 'list')?.props.accessibilityLabel;

describe('child props in a svelte component', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('registers a static item whose render throws null', async () => {
    const port = portSource(
      'svelte-static-data-item',
      STATIC_CHILD_LABELS,
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
    const { App, Item } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    await expect(
      Promise.resolve().then(() => mount(ROOT_TAG, Item)),
    ).rejects.toBeNull();
    unmount(ROOT_TAG);
    mount(ROOT_TAG, App);
    await tick();
    expect(labelOfList()).toBe('a');
  });

  it('is ported and passes tsc', () => {
    expect(statusOf(ported, 'List')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  // `toArray<$FlowFixMe>` upstream: an element type of any says nothing, as no argument does
  it('reads children whose element type is any as it reads untyped ones', () => {
    const loose = CHILD_LABELS['index.tsx'].replace(
      'React.ReactElement<{ label: string }>',
      'any',
    );
    const looseOut = portSource(
      'child-registry-svelte-any',
      { 'index.tsx': loose },
      PORT_TARGET.svelte,
    );

    expect(statusOf(looseOut, 'List')).toBe('ported');
  });

  it('reads the children it has, and the one its parent adds later', async () => {
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    mount(ROOT_TAG, port.App);
    await tick();
    const first = labelOfList();
    const app = fabric.find(node => node.props.testID === 'app');
    fabric.fireEvent(Object(app?.instanceHandle), 'topLayout', {});
    await tick();

    expect([first, labelOfList()]).toEqual(['a', 'a,b']);
  });
});
