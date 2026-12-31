// A ref on a child component with a handle reaches that handle in a Svelte port
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import {
  CHILD_HANDLE_FILES,
  CHILD_HANDLE_PLAIN,
} from '../port/child-handle.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_872;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe('a ref on a child, in svelte', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('reaches the handle the child exposes', async () => {
    const ported = portSource(
      'child-handle-svelte',
      CHILD_HANDLE_FILES,
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'Picker')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    fabric.reset();

    mount(ROOT_TAG, port.Picker);
    await tick();
    const open = fabric.find(node => node.props.testID === 'open');
    fabric.fireEvent(Object(open?.instanceHandle), 'topLayout', {});
    await tick();

    expect(fabric.find(node => node.props.testID === 'focused')).toBeDefined();
  });

  it('is refused on a child that hands out none', () => {
    const ported = portSource(
      'child-handle-plain-svelte',
      CHILD_HANDLE_PLAIN,
      PORT_TARGET.svelte,
    );

    expect(statusOf(ported, 'Holder')).toBe(
      'a ref other than the forwarded one',
    );
  });
});
