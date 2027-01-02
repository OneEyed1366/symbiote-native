// The component of a kept class: one instance, one `render` for each change of what it read
import { createComponent, createMemo, createSignal } from 'solid-js';
import { mapArray, mergeProps, splitProps } from 'solid-js';
import { createEffect, on, onCleanup, onMount } from 'solid-js';
import type { JSX } from 'solid-js';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { createElement, insert, spread } from '@symbiote-native/solid/renderer';
import { hostInstance } from '../index';
import type { IHostInstance } from '../index';
import {
  childrenOf,
  isSymbioteNode,
  propsOf,
  whenCommitted,
} from '@symbiote-native/engine';
import { createRenderEffect, getOwner, runWithOwner, untrack } from 'solid-js';
import { asChild } from './ported-props';
import { readChildren, withoutTokens } from './child-token';
import { indexDrawnChildren } from '@symbiote-native/engine/port-runtime';

import {
  copyStatics,
  drawData,
  isDrawnElement,
  renderPorted,
} from '@symbiote-native/engine/port-runtime';
import type { IDrawing, IDrawn } from '@symbiote-native/engine/port-runtime';

const LIVE_NODE = Symbol('symbiote-live-child-node');

function liveNodeOf(value: unknown): ISymbioteNode | undefined {
  if (!isDrawnElement(value)) return undefined;
  const node: unknown = Reflect.get(value, LIVE_NODE);
  return isSymbioteNode(node) ? node : undefined;
}

// A live node holds no `.props`: a kept reader gets a descriptor around that same node
function drawnChildView(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(drawnChildView);
  if (!isSymbioteNode(value)) return value;
  const descriptor = drawData({
    type: value.component,
    props: propsOf(value),
    children: childrenOf(value),
  });
  Object.defineProperty(descriptor, LIVE_NODE, {
    value,
    enumerable: true,
  });
  return descriptor;
}

const isComponent = (type: unknown): type is (props: object) => JSX.Element =>
  typeof type === 'function';

function resolvedView(value: unknown): unknown {
  let current = value;
  while (typeof current === 'function') current = current();
  if (Array.isArray(current)) return current.map(resolvedView);
  return current;
}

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
      const drawn = drawElement(element);
      return createMemo(() => (isElement() ? drawn() : item()));
    },
  );
  return createMemo(() =>
    resolvedView(hasElements() ? drawnItems() : content()),
  );
}

// A cloned child's `ref` may register its own cleanup after the commit
function bindDrawnRef(
  host: IHostInstance,
  read: () => unknown,
) {
  function attach(callback: unknown) {
    if (typeof callback !== 'function') return;
    const owner = getOwner();
    const deliver = () => {
      const release: unknown = callback(host);
      if (typeof release === 'function') onCleanup(() => release());
    };
    onCleanup(whenCommitted(host, () => runWithOwner(owner, deliver)));
  }
  createRenderEffect(on(createMemo(read), attach));
}

function drawHostNode(tag: string, read: () => IDrawn | null | undefined) {
  // Written ones first, else the ones a `{...this.props}` carried
  const inside = () => read()?.children ?? read()?.props.children;
  const live = liveNodeOf(read());
  const node = live ?? createElement(tag);
  spread(
    node,
    () => {
      const props = { ...read()?.props };
      delete props.ref;
      return props;
    },
    true,
  );
  const host = hostInstance(node);
  if (host) bindDrawnRef(host, () => read()?.props.ref);
  if (!live) insert(node, drawContent(inside));
  return node;
}

function drawComponentNode(
  tag: (props: object) => JSX.Element,
  read: () => IDrawn | null | undefined,
) {
  const inside = () => read()?.children ?? read()?.props.children;
  const isFilled = createMemo(() => inside() !== undefined);
  let content: (() => unknown) | undefined;
  const handedOn = {
    get children() {
      if (!isFilled()) return undefined;
      content ??= drawContent(inside);
      return content();
    },
  };
  return createComponent(
    tag,
    mergeProps(() => read()?.props ?? {}, handedOn),
  );
}

// Only a tag change rebuilds the view: inner props and children update in place
function drawElement(read: () => IDrawn | null | undefined): () => unknown {
  const type = createMemo(() => read()?.type);
  return createMemo(() => {
    const tag = type();
    if (isComponent(tag)) return untrack(() => drawComponentNode(tag, read));
    if (typeof tag !== 'string') return null;
    return untrack(() => drawHostNode(tag, read));
  });
}

// Kept apart so the component body reads as one ordered lifecycle sequence
function notifyPropUpdates(self: IDrawing, redraws: () => unknown): void {
  const changed = () => {
    redraws();
    return { ...self.props };
  };
  createEffect(on(changed, () => self.reportUpdated(), { defer: true }));
}

function scheduleReportMounted(self: IDrawing, isMounted: () => boolean): void {
  // Refs of cloned host children attach on commit, which lands before this microtask
  onMount(() => {
    void Promise.resolve().then(() => {
      if (isMounted()) self.reportMounted();
    });
  });
}

export function keptElement<TKept extends new (props: never) => IDrawing>(
  Kept: TKept,
): ((
  props: Omit<ConstructorParameters<TKept>[0], 'ref'> & {
    ref?: (instance: InstanceType<TKept>) => void;
  },
) => JSX.Element) &
  Omit<TKept, 'prototype'>;
export function keptElement(Kept: new (props: object) => IDrawing) {
  const forwardsRef =
    'forwardsRefProp' in Kept && Boolean(Reflect.get(Kept, 'forwardsRefProp'));
  const component = (props: {
    ref?: unknown;
    children?: JSX.Element;
  }): unknown => {
    // React keeps `ref` out of `this.props`, except ref-relay wrappers
    const [own, live] = splitProps(props, ['ref', 'children']);
    // Built once: a `render` that reads `children` again must not build the subtree again. A child
    // with no view answers with its props, which `render` may read, and drawing leaves it out
    const read = readChildren(() => own.children);
    const built = () => drawnChildView(read());
    const self = new Kept(
      mergeProps(live, {
        get children() {
          return built();
        },
        ...(forwardsRef
          ? {
              get ref() {
                return own.ref;
              },
            }
          : {}),
      }),
    );
    const [redraws, redraw] = createSignal(undefined, { equals: false });
    self.forceUpdate = () => void redraw(undefined);
    if (!forwardsRef && typeof own.ref === 'function') own.ref(self);
    const drawn = createMemo(() => {
      redraws();
      return renderPorted(self);
    });
    let mounted = true;
    onCleanup(() => {
      mounted = false;
    });
    scheduleReportMounted(self, () => mounted);
    onCleanup(() => self.componentWillUnmount?.());
    notifyPropUpdates(self, redraws);
    const view = drawContent(drawn);
    // A class that draws nothing answers a parent that reads its children with its props
    const answer = asChild(self.props);
    return answer === null ? view : () => (drawn() === null ? answer : view());
  };
  return copyStatics(component, Kept);
}
