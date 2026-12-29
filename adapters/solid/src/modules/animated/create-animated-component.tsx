// createAnimatedComponent for @symbiote-native/solid: wraps a base component so its props may
// carry AnimatedNodes. The Solid twin of adapters/{react,vue}/src/modules/animated/
// create-animated-component; grown from components/scroll-view/animated-host.tsx, which was the
// same body pinned to `symbiote-view` and is absorbed by this file.
//
// A GENERIC WRAP IS POSSIBLE HERE, unlike Svelte. A Solid component is a plain function and
// `createComponent(Comp, props)` is an ordinary runtime call over any component reference — the
// same call compiled JSX itself emits. Svelte's four hand-authored .svelte files exist because a
// compiled Svelte component is not invocable that way; Angular's six explicit @Components exist
// because AOT-under-Metro ships no JIT. Neither constraint applies.
//
// The per-FRAME path never comes through here: value.setValue / animation -> flushValue ->
// AnimatedProps.update() -> setNativeProps(node). Under the native driver not even that runs — the
// UI thread owns the props once the leaf is connected to the view tag. This wrap only supplies the
// DECLARATIVE bag (animated nodes replaced by their current values) so first paint and every
// non-animated recompute carry concrete numbers.
//
// THE COMMIT-TIMING TRAP IS LIVE HERE. This adapter commits through `requestCommit()`, which is
// microtask-coalesced, so a mount-time effect runs BEFORE the node has a Fabric tag and the native
// half of the reconcile would silently no-op. `whenCommitted` is the retry seam (Angular passes the
// same thing for the same reason). Only the NATIVE half is deferred — the leaf is always built and
// attached to the value graph synchronously, because a deferred build sits behind a canceller the
// next reconcile drops.

import type { HostComponent } from 'react-native';
import {
  createEffect,
  mergeProps,
  onCleanup,
  splitProps,
  type Component,
  type Ref,
} from 'solid-js';
import {
  type AnimatedNode,
  createAnimatedLeafLifecycle,
  isNativeAnimatedAvailable,
  isSymbioteNode,
  readPassthroughStyle,
  reduceProps,
  resolveHostNode,
  whenCommitted,
} from '@symbiote-native/engine';
import type { JSX } from '../../jsx-runtime';
import { createElement, spread } from '../../renderer';
import { withStableKeys } from '../../utils/stable-keys';

// RN's prop carrying already-rasterized values that OVERRIDE the animated prop in the committed
// props, so the ShadowTree (hit-testing) stays current while the native driver animates.
const PASSTHROUGH_PROP = 'passthroughAnimatedPropExplicitValues';

export type IAnimatedComponentProps = {
  // Animated graph nodes are valid here even where the static style expects numbers
  style?: unknown;
  // The caller gets the base instance; only the leaf sees the resolved host node
  ref?: Ref<unknown>;
  passthroughAnimatedPropExplicitValues?: unknown;
  children?: JSX.Element;
  [key: string]: unknown;
};

function splitAnimatedProps(props: IAnimatedComponentProps) {
  const [local, rest] = splitProps(props, [
    'ref',
    'children',
    PASSTHROUGH_PROP,
  ]);

  // Stable keys let removed props reach the native diff instead of lingering in `spread`
  const bag = withStableKeys(() => {
    const reduced = reduceProps({ ...rest });
    const passthroughStyle = readPassthroughStyle(local[PASSTHROUGH_PROP]);
    if (passthroughStyle !== undefined) {
      reduced.style =
        reduced.style === undefined
          ? passthroughStyle
          : [reduced.style, passthroughStyle];
    }
    return reduced;
  });
  return { local, rest, bag };
}

function watchAnimatedLifecycle(
  parts: ReturnType<typeof splitAnimatedProps>,
  lifecycle: ReturnType<typeof createAnimatedLeafLifecycle>,
  readNode: () => unknown,
): void {
  createEffect(() => {
    const current = { ...parts.rest };
    const instance = readNode();
    const target = isSymbioteNode(instance) ? instance : null;
    const passthrough = parts.local[PASSTHROUGH_PROP];
    const wants =
      passthrough !== undefined &&
      passthrough !== null &&
      isNativeAnimatedAvailable();
    lifecycle.reconcile(
      current,
      target,
      wants,
      target === null ? undefined : bind => whenCommitted(target, bind),
    );
  });
  onCleanup(() => {
    lifecycle.teardown();
  });
}

export type IWithAnimatedProps<P> = {
  [K in keyof P]: K extends 'key' | 'ref' ? P[K] : P[K] | AnimatedNode;
};

// The overload preserves each base's props while the implementation assembles a runtime bag
// String tags need `createElement` + `spread`: capitalized JSX compiles to `createComponent`
export function createAnimatedComponent<
  P extends object = IAnimatedComponentProps,
>(Base: HostComponent<P>): Component<IWithAnimatedProps<P>>;
export function createAnimatedComponent<
  P extends object = IAnimatedComponentProps,
>(Base: Component<P> | string): Component<IWithAnimatedProps<P>>;
export function createAnimatedComponent(
  Base: Component<object> | string | HostComponent<object>,
): (props: IAnimatedComponentProps) => JSX.Element {
  return function AnimatedComponent(
    props: IAnimatedComponentProps,
  ): JSX.Element {
    const parts = splitAnimatedProps(props);
    const { local, bag } = parts;
    // The commit mirror keys on the raw node, so keep it outside Solid's reactive proxies
    let node: unknown = null;
    const lifecycle = createAnimatedLeafLifecycle('solid');
    const captureRef = (instance: unknown): void => {
      node = resolveHostNode(instance);
      if (typeof local.ref === 'function') local.ref(instance);
    };
    watchAnimatedLifecycle(parts, lifecycle, () => node);

    // One merge preserves an explicitly undefined value; the getter keeps children lazy
    const childProps = mergeProps(bag, {
      ref: captureRef,
      get children(): JSX.Element {
        return local.children;
      },
    });

    // Narrowed HERE and not around the whole factory: `Base` is a parameter captured by this inner
    // function, so a check outside it does not reach the JSX below.
    if (typeof Base === 'string') {
      const element = createElement(Base);
      spread(element, childProps, false);
      // createElement's return type is the renderer's node union, which includes the SURFACE — a
      // root the renderer is handed, never something a tag produces. Narrowed rather than cast, and
      // thrown rather than defaulted: returning null here would paint nothing and stay green.
      if (!isSymbioteNode(element))
        throw new Error(
          `createAnimatedComponent: <${Base}> did not build a host node`,
        );
      return element;
    }

    if (typeof Base !== 'function')
      throw new Error('createAnimatedComponent: base is not a Solid component');
    return <Base {...childProps} />;
  };
}
