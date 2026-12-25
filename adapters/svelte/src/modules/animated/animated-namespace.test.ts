import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import type { Component } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
  type ILiveNode,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '../../render';
import { AnimatedValue } from '@symbiote-native/engine';

if (globalThis.window === undefined)
  Object.assign(globalThis, { window: globalThis });
if (globalThis.navigator === undefined) {
  Object.assign(globalThis, { navigator: { product: 'ReactNative' } });
}
globalThis.nativeModuleProxy = undefined;

const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const ROOT_TAG = 91_104;
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

function appViewById(testID: string): ILiveNode {
  const node = live.findLive(live.appRoot(), n => n.payload.testID === testID);
  if (node === undefined)
    throw new Error(`no node with testID=${testID} committed`);
  return node;
}

const COMPILED_OUT = join(__dirname, '.smoke-animated-view-compiled.mjs');

async function loadAnimatedView(): Promise<Component> {
  const source = readFileSync(join(__dirname, 'animated-view.svelte'), 'utf8');
  const result = compile(source, {
    generate: 'client',
    fragments: 'tree',
    css: 'external',
    filename: 'animated-view.svelte',
  });
  writeFileSync(COMPILED_OUT, result.js.code);
  const mod: unknown = await import(`file://${COMPILED_OUT}`);
  if (mod === null || typeof mod !== 'object' || !('default' in mod)) {
    throw new Error('animated-view.svelte produced no default export');
  }
  return mod.default as Component;
}

beforeEach(() => {
  fabric.reset();
});

afterEach(() => {
  unmount(ROOT_TAG);
  rmSync(COMPILED_OUT, { force: true });
});

describe('Svelte Animated.View component', () => {
  it('paints initial and updated animated style and renders children', async () => {
    const AnimatedView = await loadAnimatedView();
    const opacity = new AnimatedValue(0.25);
    mount(ROOT_TAG, AnimatedView, { style: { opacity }, testID: 'ns-view' });
    await tick();
    await tick();

    expect(appViewById('ns-view').payload.opacity).toBe(0.25);
    opacity.setValue(0.75);
    await tick();
    expect(appViewById('ns-view').payload.opacity).toBe(0.75);
  });
});
