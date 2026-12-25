// The component of a kept class: one instance, whose `render` runs inside Vue's own render
import {
  defineComponent,
  getCurrentInstance,
  h,
  isVNode,
} from '@vue/runtime-core';
import { onBeforeUpdate, shallowReactive, useAttrs } from '@vue/runtime-core';
import { onBeforeUnmount, onMounted, onUpdated } from '@vue/runtime-core';
import type { Component, DefineSetupFnComponent } from '@vue/runtime-core';
import type { Slots, VNode, VNodeChild } from '@vue/runtime-core';
import { flushScheduledCommits, hostInstance } from '@symbiote-native/vue';

import { narrowRef } from './narrow-ref';
import { copyStatics, isDrawnElement, renderPorted } from './ported-component';
import type { IDrawing, IDrawn } from './ported-component';

const CHILDREN = 'children';
const FORWARDS_REF_PROP = 'forwardsRefProp';
const REF_KEY = 'ref';
const noopRef = (): void => {};
const forwardedRefs = new WeakMap<object, unknown>();

type IRefCleanupState = {
  release: (() => void) | undefined;
  attachedRef: unknown;
  attachedNode: unknown;
};

function rawRefEntry(vnode: VNode | null | undefined): object | null {
  if (!vnode || vnode.ref == null) return null;
  const raw = Array.isArray(vnode.ref)
    ? vnode.ref[vnode.ref.length - 1]
    : vnode.ref;
  return raw && typeof raw === 'object' && 'r' in raw ? raw : null;
}

// Vue ignores functions returned from template refs and re-calls function refs on update
function wrapCleanupRef(
  rendered: VNodeChild,
  state: IRefCleanupState,
): VNodeChild {
  if (!isVNode(rendered)) return rendered;
  const raw = rawRefEntry(rendered);
  if (!raw) return rendered;
  const ref: unknown = Reflect.get(raw, 'r');
  if (typeof ref !== 'function') return rendered;
  const wrapped = (node: unknown): void => {
    if (node === null) {
      state.release?.();
      state.release = undefined;
      state.attachedRef = undefined;
      state.attachedNode = undefined;
      return;
    }
    if (ref === state.attachedRef && node === state.attachedNode) return;
    state.release?.();
    state.release = undefined;
    state.attachedRef = ref;
    state.attachedNode = node;
    const cleanup = ref(node);
    state.release = typeof cleanup === 'function' ? cleanup : () => ref(null);
  };
  const next = { ...raw, r: wrapped };
  if (Array.isArray(rendered.ref)) {
    Reflect.set(rendered, 'ref', [...rendered.ref.slice(0, -1), next]);
  } else {
    Reflect.set(rendered, 'ref', next);
  }
  return rendered;
}

// `attrs` is not reactive, so a `computed` or a method over `this.props` reads this mirror
// The slot stands for `children`, so a `{...this.props}` hands it on as React does
function useLiveProps(
  slots: Slots,
  instance: ReturnType<typeof getCurrentInstance>,
  forwardsRef: boolean,
): object {
  const attrs = useAttrs();
  const live = shallowReactive<Record<string, unknown>>({});
  const sync = (): void => {
    let refProp: unknown;
    if (forwardsRef && instance?.vnode) {
      // Vue reads `vnode.ref` before `setup`; swap `raw.r` with noop to suppress instance calls
      const raw = rawRefEntry(instance.vnode);
      if (raw) {
        const current: unknown = Reflect.get(raw, 'r');
        if (current === noopRef) {
          refProp = forwardedRefs.get(raw);
        } else {
          refProp = current;
          forwardedRefs.set(raw, current);
          Reflect.set(raw, 'r', noopRef);
        }
      }
    }
    for (const key of Object.keys(live)) if (!(key in attrs)) delete live[key];
    Object.assign(
      live,
      attrs,
      slots.default && { [CHILDREN]: slots.default },
      forwardsRef && { [REF_KEY]: refProp },
    );
  };
  sync();
  onBeforeUpdate(sync);
  return live;
}

const isComponent = (type: unknown): type is Component =>
  typeof type !== 'string';

// What stands under an element: a slot, elements of `render`, VNodes the code made, text
function resolve(content: unknown): VNodeChild {
  if (typeof content === 'function') return resolve(content());
  if (Array.isArray(content)) return content.map(resolve);
  if (isDrawnElement(content)) return draw(content);
  const isShown =
    typeof content === 'string' ||
    typeof content === 'number' ||
    isVNode(content);
  return isShown ? content : null;
}

function draw(element: IDrawn): VNode {
  const { [CHILDREN]: spread, ...props } = element.props;
  // Written ones first, else the ones a `{...this.props}` carried
  const inside = CHILDREN in element ? element.children : spread;
  const filled = inside === undefined ? undefined : () => resolve(inside);
  const { type } = element;
  // The `ref` of a component is its instance, only a host one is narrowed to the engine node
  if (isComponent(type)) return h(type, props, filled && { default: filled });
  return h(type, narrowRef(props, hostInstance), filled?.() ?? undefined);
}

// Template refs pass a string key, so keep string assignable alongside a declared ref prop
type IWithTemplateRef<TProps> = TProps extends { ref?: infer TRef }
  ? Omit<TProps, 'ref'> & { ref?: TRef | string }
  : TProps;

// The class itself is the parameter: a generic one is no `new (props: TProps)` to infer from.
// A plain `Component` is no JSX tag, the type `defineComponent` itself returns is
export function keptElement<TKept extends new (props: never) => IDrawing>(
  Kept: TKept,
): DefineSetupFnComponent<
  IWithTemplateRef<ConstructorParameters<TKept>[0] & object>
> &
  Omit<TKept, 'prototype'>;
export function keptElement(Kept: new (props: object) => IDrawing): Component {
  const forwardsRef =
    FORWARDS_REF_PROP in Kept && Boolean(Reflect.get(Kept, FORWARDS_REF_PROP));
  const component = defineComponent({
    inheritAttrs: false,
    setup(_, { slots, expose }) {
      const instance = getCurrentInstance();
      const self = new Kept(useLiveProps(slots, instance, forwardsRef));
      const cleanupState: IRefCleanupState = {
        release: undefined,
        attachedRef: undefined,
        attachedNode: undefined,
      };
      self.forceUpdate = () => instance?.proxy?.$forceUpdate();
      expose(self);
      onMounted(() => {
        flushScheduledCommits();
        self.reportMounted();
      });
      onUpdated(() => {
        flushScheduledCommits();
        self.reportUpdated();
      });
      onBeforeUnmount(() => {
        cleanupState.release?.();
        cleanupState.release = undefined;
        cleanupState.attachedRef = undefined;
        cleanupState.attachedNode = undefined;
        self.componentWillUnmount?.();
      });
      return () => {
        const rendered = resolve(renderPorted(self));
        if (!forwardsRef) return rendered;
        return wrapCleanupRef(rendered, cleanupState);
      };
    },
  });
  return copyStatics(component, Kept);
}
