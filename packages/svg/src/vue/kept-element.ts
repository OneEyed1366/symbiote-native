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
import { hostInstance } from '@symbiote-native/vue';

import { narrowRef } from '@symbiote-native/engine/port-runtime';
import { isDrawnElement } from '@symbiote-native/engine/port-runtime';
import type { IDrawing, IDrawn } from '@symbiote-native/engine/port-runtime';

const CHILDREN = 'children';

// `attrs` is not reactive, so a `computed` or a method over `this.props` reads this mirror
// The slot stands for `children`, so a `{...this.props}` hands it on as React does
function useLiveProps(slots: Slots): object {
  const attrs = useAttrs();
  const live = shallowReactive<Record<string, unknown>>({});
  const sync = (): void => {
    for (const key of Object.keys(live)) if (!(key in attrs)) delete live[key];
    Object.assign(live, attrs, slots.default && { [CHILDREN]: slots.default });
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

// The class itself is the parameter: a generic one is no `new (props: TProps)` to infer from.
// A plain `Component` is no JSX tag, the type `defineComponent` itself returns is
export function keptElement<TKept extends new (props: never) => IDrawing>(
  Kept: TKept,
): DefineSetupFnComponent<ConstructorParameters<TKept>[0] & object>;
export function keptElement(Kept: new (props: object) => IDrawing): Component {
  return defineComponent({
    inheritAttrs: false,
    setup(_, { slots, expose }) {
      const self = new Kept(useLiveProps(slots));
      const instance = getCurrentInstance();
      self.forceUpdate = () => instance?.proxy?.$forceUpdate();
      expose(self);
      onMounted(() => self.reportMounted());
      onUpdated(() => self.reportUpdated());
      onBeforeUnmount(() => self.componentWillUnmount?.());
      return () => resolve(self.render());
    },
  });
}
