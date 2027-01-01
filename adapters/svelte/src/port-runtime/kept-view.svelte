<!-- The component of a kept class: one instance, one `render` for each change of what it read -->
<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import type { Snippet } from 'svelte';
  import { ChildHandle, ChildToken, currentChildRegistry } from './child-token';
  import DrawnValue from './drawn-value.svelte';
  import { mergeProps } from './merge-props';
  import { isDrawnElement } from '@symbiote-native/engine/port-runtime';
  import type { IDrawing } from '@symbiote-native/engine/port-runtime';
  import { openRegistry } from './ported-props.svelte';

  type IProps = {
    Kept: new (props: object) => IDrawing;
    ref?: unknown;
    children?: Snippet;
    [name: string]: unknown;
  };

  let { Kept, ref, children, ...live }: IProps = $props();

  function hasChildHandle(value: unknown, handle: ChildHandle): boolean {
    if (value === handle) return true;
    if (Array.isArray(value)) return value.some(each => hasChildHandle(each, handle));
    if (!isDrawnElement(value)) return false;
    return hasChildHandle(value.children, handle) || hasChildHandle(value.props.children, handle);
  }

  const parentRegistry = currentChildRegistry();
  const ownRegistry = openRegistry();

  const childHandle = $derived(children ? new ChildHandle(children, ownRegistry) : undefined);

  // React keeps `ref` out of `this.props`, and a handle exposes children both as snippet and data
  const self = untrack(
    () =>
      new Kept(
        mergeProps(live, {
          get children() {
            return childHandle;
          },
        }),
      ),
  );
  if (typeof ref === 'function') ref(self);
  let redraws = $state(0);
  self.forceUpdate = () => {
    redraws += 1;
  };
  // Reading is what subscribes, so what is read here is only counted
  const track = (...reads: unknown[]): number => reads.length;
  const drawn = $derived.by(() => {
    track(redraws);
    return self.render();
  });
  const drawsChildren = $derived(childHandle !== undefined && hasChildHandle(drawn, childHandle));
  // A class that draws nothing registers its live props with a reading parent
  $effect.pre(() => {
    if (!parentRegistry || drawn !== null) return;
    return parentRegistry.register(new ChildToken(self.props));
  });
  onMount(() => self.reportMounted());
  onDestroy(() => self.componentWillUnmount?.());
  // An update is a change of any prop or a redraw, spreading the props reads each of them
  $effect(() => {
    track(redraws, { ...self.props });
    untrack(() => self.reportUpdated());
  });
</script>

<DrawnValue value={drawn} />
{#if children && !drawsChildren}
  {@render children()}
{/if}
