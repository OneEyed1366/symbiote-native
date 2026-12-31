// React's `useEffect(run, deps)` as Vue lifecycle: copied next to every port that runs an effect
import { flushScheduledCommits } from '@symbiote-native/vue';
import { onMounted, onUnmounted, onUpdated, watch } from '@vue/runtime-core';

// First run after mount, as React's; again when a dep changes, or after every render without deps
export function runEffect(run: () => unknown, deps?: (() => unknown)[]): void {
  let cleanup: unknown;
  let isMounted = false;
  const runCleanup = (): void => {
    if (typeof cleanup === 'function') cleanup();
  };
  const rerun = (): void => {
    runCleanup();
    // As React's, the run meets nodes the engine has committed
    flushScheduledCommits();
    cleanup = run();
  };
  // A dep that changes before mount is read by the first run, so only later changes rerun it
  if (deps !== undefined && deps.length > 0) {
    watch(
      deps,
      () => {
        if (isMounted) rerun();
      },
      { flush: 'post' },
    );
  }
  if (deps === undefined) onUpdated(rerun);
  onMounted(() => {
    isMounted = true;
    rerun();
  });
  onUnmounted(runCleanup);
}
