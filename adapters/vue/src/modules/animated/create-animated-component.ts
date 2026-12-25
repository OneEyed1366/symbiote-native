// The engine owns animated props and their per-frame updates
// Vue rebuilds the leaf on render and reconciles it after commit

import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  shallowRef,
  type Component,
  type DefineSetupFnComponent,
  type SetupContext,
} from '@vue/runtime-core';
import {
  createAnimatedLeafLifecycle,
  isNativeAnimatedAvailable,
  isSymbioteNode,
  reduceProps,
  readPassthroughStyle,
  resolveHostNode,
} from '@symbiote-native/engine';
import { normalizeVueAttrs } from '../../utils/normalize-attrs';
import type { HostComponent } from 'react-native';

// RN's prop carrying explicit (already-rasterized) values that override the animated prop in
// the COMMITTED props (sticky-header passthrough). Named once here so render/reconcile agree.
const PASSTHROUGH_PROP = 'passthroughAnimatedPropExplicitValues';

// Reads either a functional component's or a stateful defineComponent's display name, without a
// cast, for the wrapper's devtools name. A string base IS its own name — an intrinsic tag carries
// no displayName to read.
function baseName(component: Component | string): string {
  if (typeof component === 'string') return component;
  if (
    component === null ||
    (typeof component !== 'function' && typeof component !== 'object')
  ) {
    return 'Anonymous';
  }
  const display = Reflect.get(component, 'displayName');
  if (typeof display === 'string') return display;
  const name = Reflect.get(component, 'name');
  if (typeof name === 'string') return name;
  return 'Anonymous';
}

// The exposed handle must follow the instance captured after mount
function publicInstanceProxy(instanceRef: { value: unknown }) {
  return new Proxy(Object.create(null), {
    get: (_target, key): unknown => {
      const instance = instanceRef.value;
      if (instance === null || typeof instance !== 'object') return undefined;
      return Reflect.get(instance, key);
    },
    has: (_target, key): boolean => {
      const instance = instanceRef.value;
      return (
        instance !== null &&
        typeof instance === 'object' &&
        Reflect.has(instance, key)
      );
    },
  });
}

// Prepare the values once so render and reconciliation use the same props
function prepareAnimatedProps(rawAttrs: Record<string, unknown>) {
  const attrs = normalizeVueAttrs(rawAttrs);
  const rest: Record<string, unknown> = {};
  let passthrough: unknown;
  for (const key of Object.keys(attrs)) {
    if (key === PASSTHROUGH_PROP) {
      passthrough = attrs[key];
      continue;
    }
    rest[key] = attrs[key];
  }
  const reduced = reduceProps(rest);
  const passthroughStyle = readPassthroughStyle(passthrough);
  if (passthroughStyle !== undefined) {
    reduced.style =
      reduced.style === undefined
        ? passthroughStyle
        : [reduced.style, passthroughStyle];
  }
  return { rest, reduced, passthrough };
}

// The base may be an intrinsic TAG, not only a component: `Animated.View` is built over `View`,
// and a primitive that becomes a public tag hands this a string. `h()` takes either.
export function createAnimatedComponent<P extends object>(
  Component: HostComponent<P>,
): DefineSetupFnComponent<P>;
export function createAnimatedComponent(
  Component: Component | string,
): ReturnType<typeof makeAnimatedComponent>;
export function createAnimatedComponent(
  Component: Component | string,
): unknown {
  return makeAnimatedComponent(Component);
}

function makeAnimatedComponent(Component: Component | string) {
  return defineComponent({
    name: `Animated(${baseName(Component)})`,
    inheritAttrs: false,
    setup(_props, { attrs: rawAttrs, slots, expose }: SetupContext) {
      // shallowRef, not ref: a deep ref() would run it through toReactive() and hand back a
      // Proxy, missing the engine's WeakMap mirror. Same rule as Switch / ScrollView host nodes.
      const nodeRef = shallowRef<unknown>(null);
      // The base component's public instance (a ScrollView handle, or the host node for View),
      // forwarded to a parent ref via expose(). shallowRef: it may itself BE an engine node.
      const instanceRef = shallowRef<unknown>(null);

      // Reconcile after render, when `currentRest` holds the latest props
      const lifecycle = createAnimatedLeafLifecycle('vue');
      // The props the next reconcile should wire in, refreshed by render each pass.
      let currentRest: Record<string, unknown> = {};
      let wantsNative = false;

      function reconcile(): void {
        lifecycle.reconcile(
          currentRest,
          isSymbioteNode(nodeRef.value) ? nodeRef.value : null,
          wantsNative,
        );
      }

      onMounted(reconcile);
      onUpdated(reconcile);
      onBeforeUnmount(() => lifecycle.teardown());

      // On mount the base hands back its public instance; resolve it to the underlying host node
      // (unwrapping a scroll-container handle via getScrollNode) for the leaf binding / event
      // attach, and keep the ORIGINAL instance for ref forwarding.
      const captureRef = (instance: unknown): void => {
        instanceRef.value = instance;
        nodeRef.value = resolveHostNode(instance);
      };

      // A delegating proxy because the instance is captured async (after mount), so a snapshot
      // exposed at setup time would be null.
      expose(publicInstanceProxy(instanceRef));

      return () => {
        const { rest, reduced, passthrough } = prepareAnimatedProps(rawAttrs);
        currentRest = rest;
        wantsNative = passthrough != null && isNativeAnimatedAvailable();
        reduced.ref = captureRef;
        // Named slots carry list rows; Vue normalizes a tag's default slot to an array
        return h(Component, reduced, slots);
      };
    },
  });
}
