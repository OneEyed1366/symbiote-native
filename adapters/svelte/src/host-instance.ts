// `findNodeHandle`, the ref to native `reactTag` lookup that interop libraries reach through
// An element ref taken with `{@attach}` is the engine node itself, so it is the host instance
// The tag is undefined until the first commit, so an uncommitted ref resolves to null as in RN
import {
  componentOf,
  getNativeTag,
  isSymbioteNode,
  dlog,
} from '@symbiote-native/engine';

export type { IHostInstance } from '@symbiote-native/engine';

// The ref type svelte2tsx emits comes from `lib.dom` tag maps that cannot be augmented,
// so app code reaches the node through this guard instead of an `as` cast
export { hostInstance } from '@symbiote-native/engine';

export function findNodeHandle(componentOrHandle: unknown): number | null {
  if (componentOrHandle === null || componentOrHandle === undefined)
    return null;
  if (typeof componentOrHandle === 'number') return componentOrHandle;
  if (!isSymbioteNode(componentOrHandle)) return null;
  const tag = getNativeTag(componentOrHandle) ?? null;
  dlog(
    `findNodeHandle: component=${componentOf(componentOrHandle)} tag=${tag}`,
  );
  return tag;
}
