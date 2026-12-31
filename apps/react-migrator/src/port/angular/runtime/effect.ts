// React's `useEffect(run, deps)` over an Angular effect: copied next to every port that runs one
import { afterRenderEffect, computed, untracked } from '@angular/core';
import { flushScheduledCommits } from '@symbiote-native/angular';

// A computed per dep reruns the effect only when that dep's value changes, as React compares deps.
// With no deps it reruns on any signal it reads, the closest to React's run after every render
export function runEffect(run: () => unknown, deps?: (() => unknown)[]): void {
  const watched = deps?.map(dep => computed(dep));
  // After the render: a plain effect runs before the template draws what the run writes to
  afterRenderEffect(onCleanup => {
    for (const dep of watched ?? []) dep();
    // As React's, the run meets committed nodes
    untracked(flushScheduledCommits);
    const cleanup = watched === undefined ? run() : untracked(run);
    if (typeof cleanup === 'function') onCleanup(() => cleanup());
  });
}
