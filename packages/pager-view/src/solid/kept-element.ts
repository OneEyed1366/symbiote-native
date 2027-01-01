// The component of a kept class: one instance, one `render` for each change of what it read
import { createComponent, createMemo, createSignal } from 'solid-js';
import { mapArray, mergeProps, splitProps } from 'solid-js';
import { createEffect, on, onCleanup, onMount } from 'solid-js';
import type { JSX } from 'solid-js';
import { createElement, insert, spread } from '@symbiote-native/solid/renderer';
import { hostInstance } from '@symbiote-native/solid';
import { asChild } from './ported-props';
import { readChildren, withoutTokens } from './child-token';
import { indexDrawnChildren } from '@symbiote-native/engine/port-runtime';
import { narrowRef } from '@symbiote-native/engine/port-runtime';
import { isDrawnElement } from '@symbiote-native/engine/port-runtime';
import type { IDrawing, IDrawn } from '@symbiote-native/engine/port-runtime';

const isComponent = (type: unknown): type is (props: object) => JSX.Element =>
  typeof type === 'function';

export function drawContent(read: () => unknown): () => unknown {
  const content = createMemo(() => withoutTokens(read()));
  const list = createMemo((): unknown[] => [content()].flat(Infinity));
  const hasElements = createMemo(() => list().some(isDrawnElement));
  const items = createMemo(() => indexDrawnChildren(list()));
  const drawnItems = mapArray(
    () => [...items().keys()],
    key => {
      const item = createMemo(() => items().get(key));
      const isElement = createMemo(() => isDrawnElement(item()));
      const element = (): IDrawn | undefined => {
        const value = item();
        return isDrawnElement(value) ? value : undefined;
      };
      return createMemo(() => (isElement() ? drawElement(element) : item()));
    },
  );
  return createMemo(() => (hasElements() ? drawnItems() : content()));
}

function drawElement(read: () => IDrawn | null | undefined): () => unknown {
  const type = createMemo(() => read()?.type);
  // Written ones first, else the ones a `{...this.props}` carried
  const inside = () => read()?.children ?? read()?.props.children;
  const isFilled = createMemo(() => inside() !== undefined);
  return createMemo(() => {
    const tag = type();
    // The `ref` of a component is its instance, only a host one is narrowed to the engine node
    if (isComponent(tag)) {
      const content = isFilled() ? drawContent(inside) : undefined;
      const handedOn = content && {
        get children() {
          return content();
        },
      };
      return createComponent(
        tag,
        mergeProps(() => read()?.props ?? {}, handedOn ?? {}),
      );
    }
    if (typeof tag !== 'string') return null;
    const node = createElement(tag);
    spread(node, () => narrowRef(read()?.props ?? {}, hostInstance), true);
    insert(node, drawContent(inside));
    return node;
  });
}

export function keptElement<TKept extends new (props: never) => IDrawing>(
  Kept: TKept,
): (props: ConstructorParameters<TKept>[0]) => JSX.Element;
export function keptElement(Kept: new (props: object) => IDrawing) {
  return (props: { ref?: unknown; children?: JSX.Element }): unknown => {
    // React keeps `ref` out of `this.props`
    const [own, live] = splitProps(props, ['ref', 'children']);
    // Built once: a `render` that reads `children` again must not build the subtree again. A child
    // with no view answers with its props, which `render` may read, and drawing leaves it out
    const built = readChildren(() => own.children);
    const self = new Kept(
      mergeProps(live, {
        get children() {
          return built();
        },
      }),
    );
    const [redraws, redraw] = createSignal(undefined, { equals: false });
    self.forceUpdate = () => void redraw(undefined);
    if (typeof own.ref === 'function') own.ref(self);
    const drawn = createMemo(() => {
      redraws();
      return self.render();
    });
    onMount(() => self.reportMounted());
    onCleanup(() => self.componentWillUnmount?.());
    // An update is a change of any prop or a redraw, spreading the props reads each of them
    const changed = () => {
      redraws();
      return { ...self.props };
    };
    createEffect(on(changed, () => self.reportUpdated(), { defer: true }));
    const view = drawContent(drawn);
    // A class that draws nothing answers a parent that reads its children with its props
    const answer = asChild(self.props);
    return answer === null ? view : () => (drawn() === null ? answer : view());
  };
}
