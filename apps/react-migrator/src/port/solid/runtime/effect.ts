// A React effect as Solid lifecycle: copied next to every port that runs one
import { flushScheduledCommits } from '@symbiote-native/solid';
import { createEffect, on, onCleanup, onMount, untrack } from 'solid-js';

// Runs after mount, again when a dep changes, with the previous cleanup first; no deps reruns on
// any change the effect reads, the closest Solid has to React's run after every render
export function runEffect(run: () => unknown, deps?: (() => unknown)[]): void {
  let cleanup: unknown;
  const runCleanup = (): void => {
    if (typeof cleanup === 'function') cleanup();
  };
  const rerun = (): void => {
    runCleanup();
    cleanup = run();
  };
  // A committed `ref` can set a signal that `on` is about to subscribe to
  const effect = deps === undefined ? rerun : on(deps, rerun);
  const afterCommit = (): void => {
    untrack(flushScheduledCommits);
    effect(undefined);
  };
  if (deps?.length === 0) onMount(afterCommit);
  else createEffect(afterCommit);
  onCleanup(runCleanup);
}
