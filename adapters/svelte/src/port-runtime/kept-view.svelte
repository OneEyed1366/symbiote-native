<!-- The component of a kept class: one instance, one `render` for each change of what it read -->
<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import type { Snippet } from 'svelte';
  import { createAttachmentKey } from 'svelte/attachments';
  import { isSymbioteNode, propsOf, type ISymbioteNode } from '@symbiote-native/engine';
  import { hostOverrides, observeHostRange } from '@symbiote-native/svelte/native-view-bridge';
  import { ChildHandle, ChildToken, currentChildRegistry } from './child-token';
  import { CHILD_ITEMS } from '@symbiote-native/engine/port-runtime';
  import DrawnValue from './drawn-value.svelte';
  import { mergeProps } from './merge-props';
  import { drawData, isDrawnElement, renderPorted } from '@symbiote-native/engine/port-runtime';
  import type { IDrawing } from '@symbiote-native/engine/port-runtime';
  import { openRegistry } from './ported-props.svelte';

  type IProps = {
    Kept: new (props: object) => IDrawing;
    readsChildren?: boolean;
    ref?: unknown;
    children?: Snippet;
    [name: string]: unknown;
  };

  let { Kept, readsChildren, ref, children, ...live }: IProps = $props();
  let start = $state<ISymbioteNode | null>(null);
  let end = $state<ISymbioteNode | null>(null);
  let roots = $state<ISymbioteNode[] | undefined>(undefined);
  const isPageWrapped = (value: unknown): value is Snippet => {
    if (typeof value !== 'function' || !(CHILD_ITEMS in value)) return false;
    const items = Reflect.get(value, CHILD_ITEMS);
    return items !== undefined && !(Array.isArray(items) && items.every(isDrawnElement));
  };
  const isOpaque = $derived(Boolean(readsChildren && children && (isPageWrapped(children) || !(CHILD_ITEMS in children))));
  $effect(() => {
    if (!isOpaque || !start || !end) return;
    return observeHostRange(start, end, next => {
      roots = next;
      untrack(() => syncOpaque());
    });
  });

  function hasChildHandle(value: unknown, handle: unknown): boolean {
    if (value === handle) return true;
    if (Array.isArray(value)) return value.some(each => hasChildHandle(each, handle));
    if (!isDrawnElement(value)) return false;
    return hasChildHandle(value.children, handle) || hasChildHandle(value.props.children, handle);
  }

  const parentRegistry = currentChildRegistry();
  const ownRegistry = openRegistry();

  const childHandle = $derived.by(() => {
    if (!children) return undefined;
    if (isOpaque && roots !== undefined) {
      return { [CHILD_ITEMS]: roots.map(node => drawData({ type: node.component, props: propsOf(node) })) };
    }
    if (typeof children === 'function' && CHILD_ITEMS in children) return children;
    return new ChildHandle(children, ownRegistry);
  });

  // Read off a real key because `ATTACHMENT_KEY` is not public, the literal is the fallback
  const ATTACHMENT_KEY_DESCRIPTION =
    createAttachmentKey().description ?? '@attach';
  const propsAttachmentKeys = (props: object): symbol[] =>
    Object.getOwnPropertySymbols(props).filter(
      key => key.description === ATTACHMENT_KEY_DESCRIPTION,
    );
  const hasCurrentRef = (value: unknown): value is { current: unknown } =>
    typeof value === 'object' && value !== null && 'current' in value;
  const forwardsRefProp = 'forwardsRefProp' in Kept && Boolean(Kept.forwardsRefProp);
  const attachForwarded = (node: unknown) => {
    if (typeof ref === 'function') return ref(node);
    if (hasCurrentRef(ref)) {
      ref.current = node;
      return () => {
        ref.current = null;
      };
    }
    const cleanups: Array<() => void> = [];
    for (const key of propsAttachmentKeys(live)) {
      const value = Reflect.get(live, key);
      if (typeof value !== 'function') continue;
      const cleanup: unknown = value(node);
      if (typeof cleanup === 'function') cleanups.push(() => cleanup());
    }
    if (cleanups.length === 0) return undefined;
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  };
  const hasForwardedTarget = () =>
    ref !== undefined ||
    propsAttachmentKeys(live).some(key => typeof Reflect.get(live, key) === 'function');

  // React keeps `ref` out of `this.props`, and a handle exposes children both as snippet and data
  const self = untrack(
    () =>
      new Kept(
        mergeProps(live, {
          get children() {
            return childHandle;
          },
          ...(forwardsRefProp
            ? {
                get ref() {
                  return hasForwardedTarget() ? attachForwarded : undefined;
                },
              }
            : {}),
        }),
      ),
  );
  if (!forwardsRefProp && typeof ref === 'function') ref(self);
  if (!forwardsRefProp && hasCurrentRef(ref)) {
    ref.current = self;
    onDestroy(() => { ref.current = null; });
  }
  let redraws = $state(0);
  self.forceUpdate = () => {
    redraws += 1;
  };
  // Reading is what subscribes, so what is read here is only counted
  const track = (...reads: unknown[]): number => reads.length;
  const drawn = $derived.by(() => {
    track(redraws);
    return renderPorted(self);
  });
  const opaqueResult = $derived(isOpaque && roots?.length === 1 && isDrawnElement(drawn) ? drawn : null);
  let stopOpaque: (() => void) | undefined;
  let syncedNode: ISymbioteNode | undefined;
  let syncedResult: unknown;
  const syncOpaque = () => {
    const node = roots?.[0];
    if (!node || !opaqueResult) {
      stopOpaque?.();
      stopOpaque = undefined;
      syncedNode = undefined;
      syncedResult = undefined;
      return;
    }
    if (node === syncedNode && opaqueResult === syncedResult) return;
    const { children: _children, ...bag } = propsOf(node);
    const merged = { ...bag, ...opaqueResult.props };
    const childRef = Reflect.get(merged, 'ref');
    delete merged.ref;
    stopOpaque?.();
    syncedNode = node;
    syncedResult = opaqueResult;
    const stopBag = hostOverrides(node, merged);
    if (typeof childRef === 'function') {
      const cleanup = childRef(node);
      stopOpaque = () => { stopBag(); if (typeof cleanup === 'function') cleanup(); else childRef(null); };
    } else if (hasCurrentRef(childRef)) {
      childRef.current = node;
      stopOpaque = () => { stopBag(); childRef.current = null; };
    } else {
      stopOpaque = stopBag;
    }
  };
  let isUnmounting = false;
  onDestroy(() => { isUnmounting = true; stopOpaque?.(); });
  $effect(() => {
    void [roots, opaqueResult];
    if (isUnmounting) return;
    untrack(syncOpaque);
  });
  const attachStart = (value: unknown) => {
    if (!isSymbioteNode(value)) return;
    start = value;
    return () => { start = null; };
  };
  const attachEnd = (value: unknown) => {
    if (!isSymbioteNode(value)) return;
    end = value;
    return () => { end = null; };
  };
  const drawsChildren = $derived(
    !isOpaque && childHandle !== undefined &&
      (hasChildHandle(drawn, childHandle) ||
        (drawn !== null && typeof childHandle === 'function')),
  );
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

{#snippet startAnchor()}
  <symbiote-range-anchor {@attach attachStart} />
{/snippet}
{#snippet endAnchor()}
  <symbiote-range-anchor {@attach attachEnd} />
{/snippet}
{#if isOpaque && children}
  {@render startAnchor()}
  {@render children()}
  {@render endAnchor()}
{/if}
{#if !isOpaque}
  <DrawnValue value={drawn} />
{/if}
{#if children && !isOpaque && !drawsChildren}
  {@render children()}
{/if}
