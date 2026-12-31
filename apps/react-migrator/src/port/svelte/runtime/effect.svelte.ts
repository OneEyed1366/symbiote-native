// React's `useEffect(run, deps)` over a Svelte effect: copied next to every port that runs one
import { flushScheduledCommits } from '@symbiote-native/svelte';
import { untrack } from 'svelte';

// A derived per dep reruns the effect only when that dep's value changes, as React compares deps.
// With no deps it reruns on any state it reads, the closest to React's run after every render
export function runEffect(run: () => unknown, deps?: (() => unknown)[]): void {
  const watched = deps?.map(dep => {
    const value = $derived(dep());
    return () => value;
  });
  $effect(() => {
    for (const read of watched ?? []) read();
    // As React's, the run meets committed nodes
    untrack(flushScheduledCommits);
    const cleanup = watched === undefined ? run() : untrack(run);
    return typeof cleanup === 'function' ? () => cleanup() : undefined;
  });
}
