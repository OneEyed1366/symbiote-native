import {
  createSurface,
  disposeRoot,
  getNativeTag,
} from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import { liveSurfaces } from './active-surface';
import './register';
import renderer from './symbiote-renderer';
import { observeHostRange } from './native-view-bridge';

installRecordingFabric();
const settle = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

// Keep the range changes together so subscription cleanup stays visible in the test
async function exerciseRange(
  parent: ISymbioteNode,
  end: ISymbioteNode,
  outside: ISymbioteNode,
  seen: ISymbioteNode[][],
): Promise<ISymbioteNode> {
  const first = renderer.createElement('view');
  renderer.insert(parent, first, end);
  await settle();
  expect(seen.at(-1)).toEqual([first]);
  const second = renderer.createElement('view');
  renderer.insert(parent, second, end);
  await settle();
  expect(seen.at(-1)).toEqual([first, second]);
  renderer.remove(first);
  await settle();
  expect(seen.at(-1)).toEqual([second]);
  const replacement = renderer.createElement('view');
  renderer.remove(second);
  renderer.insert(parent, replacement, end);
  await settle();
  expect(seen.at(-1)).toEqual([replacement]);
  renderer.remove(replacement);
  await settle();
  expect(seen.at(-1)).toEqual([]);
  const countOutside = seen.length;
  renderer.remove(outside);
  await settle();
  expect(seen).toHaveLength(countOutside);
  return first;
}

it('waits for a surface commit before reporting roots', async () => {
  const rootTag = 93_342;
  const surface = createSurface(rootTag);
  const parent = renderer.createElement('view');
  const start = renderer.createComment('');
  const end = renderer.createComment('');
  const child = renderer.createElement('view');
  renderer.insert(parent, start, null);
  renderer.insert(parent, child, null);
  renderer.insert(parent, end, null);
  const seen: ISymbioteNode[][] = [];
  const stop = observeHostRange(start, end, roots => seen.push(roots));
  try {
    await settle();
    expect(seen).toEqual([]);
    surface.appendChild(parent);
    surface.requestCommit();
    await settle();
    expect(seen.at(-1)).toEqual([child]);
  } finally {
    stop();
    disposeRoot(rootTag);
  }
});

it('observes committed roots between anchors until cleanup', async () => {
  const rootTag = 93_341;
  const surface = createSurface(rootTag);
  liveSurfaces.add(surface);
  const parent = renderer.createElement('view');
  surface.appendChild(parent);
  const start = renderer.createComment('');
  const end = renderer.createComment('');
  const outside = renderer.createElement('view');
  renderer.insert(parent, start, null);
  renderer.insert(parent, end, null);
  renderer.insert(parent, outside, null);
  const seen: ISymbioteNode[][] = [];
  const stop = observeHostRange(start, end, roots => {
    for (const root of roots) expect(getNativeTag(root)).toBeDefined();
    seen.push(roots);
  });
  try {
    const first = await exerciseRange(parent, end, outside, seen);
    renderer.insert(parent, first, end);
    await settle();
    renderer.remove(end);
    await settle();
    expect(seen.at(-1)).toEqual([]);
    renderer.insert(parent, end, null);
    await settle();
    expect(seen.at(-1)).toEqual([first]);
    stop();
    const count = seen.length;
    renderer.insert(parent, first, end);
    await settle();
    expect(seen).toHaveLength(count);
  } finally {
    stop();
    liveSurfaces.delete(surface);
    disposeRoot(rootTag);
  }
});
