// What has to act on a native node now, as an effect does, brings the batched commit forward
import { describe, expect, it, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import {
  createElement,
  createSurface,
  flushScheduledCommits,
  getNativeTag,
} from './index';
import { registerPostCommit, unregisterPostCommit } from './post-commit';

installRecordingFabric();
let nextRootTag = 9_600;
const microtask = (): Promise<void> => Promise.resolve();

function mountRequested() {
  const surface = createSurface((nextRootTag += 1));
  const node = createElement('RCTView');
  surface.appendChild(node);
  surface.requestCommit();
  return { surface, node };
}

describe('a batched commit brought forward', () => {
  it('gives a node its native tag before the microtask', () => {
    const { node } = mountRequested();

    expect(getNativeTag(node)).toBeUndefined();
    flushScheduledCommits();

    expect(getNativeTag(node)).toBeDefined();
  });

  it('is not made a second time by the microtask it overtook', async () => {
    const { surface } = mountRequested();
    const commit = vi.spyOn(surface, 'commit');

    flushScheduledCommits();
    await microtask();

    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('leaves a surface that asked for nothing alone', async () => {
    const { surface } = mountRequested();
    await microtask();
    const commit = vi.spyOn(surface, 'commit');

    flushScheduledCommits();

    expect(commit).not.toHaveBeenCalled();
  });

  it('leaves what its own commit asks for to the next microtask', async () => {
    const { surface } = mountRequested();
    const commit = vi.spyOn(surface, 'commit');
    const askAgain = (): void => surface.requestCommit();
    registerPostCommit(askAgain);

    flushScheduledCommits();
    const during = commit.mock.calls.length;
    unregisterPostCommit(askAgain);
    await microtask();

    expect([during, commit.mock.calls.length]).toEqual([1, 2]);
  });

  it('keeps the commit asked for after it', async () => {
    const { surface } = mountRequested();
    flushScheduledCommits();
    const late = createElement('RCTView');
    surface.appendChild(late);
    surface.requestCommit();
    await microtask();

    expect(getNativeTag(late)).toBeDefined();
  });
});
