// A Vue TSX port runs its setup once, so what React derives each render has to follow by itself
import { nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { FOLLOWS } from './body-derived.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

type IPort = { Parent: Component; seen: string[] };

const ROOT_TAG = 90_673;
const fabric = installRecordingFabric();
// The Vue JSX transform of the test run keys on a `vue-tsx` folder in the path
const ported = portSource(
  'body-derived-follows/vue-tsx',
  FOLLOWS,
  PORT_TARGET.vueTsx,
);
// A TSX port of a `.tsx` entry stays one
const port: IPort = await import(
  /* @vite-ignore */ join(ported.outDir, 'index.tsx')
);
const hintOf = (testID: string) =>
  fabric.find(node => node.props.testID === testID)?.props.accessibilityHint;

describe('a derived value in a Vue TSX port, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('follows the prop, and the call is made again', async () => {
    mount(ROOT_TAG, port.Parent);
    await nextTick();
    const parent = fabric.find(node => node.props.testID === 'parent');
    const first = hintOf('A');
    fabric.fireEvent(Object(parent?.instanceHandle), 'topLayout', {});
    await nextTick();

    expect([first, hintOf('B'), port.seen]).toEqual(['aa', 'bb', ['a', 'b']]);
  });
});
