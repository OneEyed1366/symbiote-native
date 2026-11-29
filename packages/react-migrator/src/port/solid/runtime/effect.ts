// A React effect as Solid lifecycle: copied next to every port that runs one
import { createEffect, on, onCleanup, onMount } from 'solid-js';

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
  if (deps === undefined) createEffect(rerun);
  else if (deps.length === 0) onMount(rerun);
  else createEffect(on(deps, rerun));
  onCleanup(runCleanup);
}
