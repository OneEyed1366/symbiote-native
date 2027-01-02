// What an element a render prop or a helper handed back is, as the descriptor the outlet draws
import { InjectionToken, TemplateRef } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import type { DescriptorOutlet } from '../index';
import { indexDrawnChildren } from '@symbiote-native/engine/port-runtime';
import { isDrawnElement } from '@symbiote-native/engine/port-runtime';
import type { IDrawn } from '@symbiote-native/engine/port-runtime';
const KEPT_PROVIDER = Symbol.for('symbiote.migrator.kept-context-provider');
export const PROJECTED_SLOT = Symbol('projected children');
export type IProjection = {
  attach: (node: unknown) => void;
  before: (node: unknown) => void;
  found: boolean;
};
export type IKeptProvider = {
  readonly token: InjectionToken<unknown>;
  readonly fallback: unknown;
  readonly slot: (
    slots: Map<InjectionToken<unknown>, WritableSignal<unknown>>,
  ) => WritableSignal<unknown>;
};
function isDrawnProvider(value: unknown): value is IKeptProvider {
  return (
    typeof value === 'object' &&
    value !== null &&
    KEPT_PROVIDER in value &&
    'token' in value &&
    value.token instanceof InjectionToken &&
    'fallback' in value &&
    'slot' in value &&
    typeof value.slot === 'function'
  );
}
type IProvide = (provider: IKeptProvider, value: unknown) => void;

type IResolve = (element: IDrawn, path: string) => IDescriptor | undefined;

type IDescriptor = DescriptorOutlet['node'];

// A text child is a string, an element is data, and what draws nothing is left out
function childrenOf(
  inside: unknown,
  path: string,
  resolve?: IResolve,
  context?: { provide?: IProvide; projection?: IProjection },
): (IDescriptor | string | typeof PROJECTED_SLOT)[] {
  if (inside === PROJECTED_SLOT) return [PROJECTED_SLOT];
  if (Array.isArray(inside)) {
    return [...indexDrawnChildren(inside)].flatMap(([key, item]) =>
      childrenOf(item, `${path}/${JSON.stringify(key)}`, resolve, context),
    );
  }
  if (typeof inside === 'string' || typeof inside === 'number')
    return [String(inside)];
  if (isDrawnElement(inside) && isDrawnProvider(inside.type)) {
    context?.provide?.(inside.type, inside.props.value);
    return childrenOf(
      inside.children ?? inside.props.children,
      path,
      resolve,
      context,
    );
  }
  const element = drawnDescriptor(inside, resolve, path, context);
  return element === undefined ? [] : [element];
}

function attachRef(
  own: Record<string, unknown>,
  callback: (node: unknown) => void,
): void {
  const original = own.ref;
  own.ref = (node: unknown) => {
    callback(node);
    if (typeof original === 'function') {
      const cleanup: unknown = original(node);
      if (typeof cleanup === 'function')
        return () => {
          callback(null);
          cleanup();
        };
      return;
    }
    if (original && typeof original === 'object' && 'current' in original)
      original.current = node;
  };
}
// Kept apart so `drawnDescriptor` handles one root-provider branch
function rootProvider(
  drawn: IDrawn,
  path: string,
  resolve?: IResolve,
  context?: { provide?: IProvide; projection?: IProjection },
): IDescriptor | undefined {
  if (!isDrawnProvider(drawn.type)) return undefined;
  context?.provide?.(drawn.type, drawn.props.value);
  const nodes = childrenOf(
    drawn.children ?? drawn.props.children,
    path,
    resolve,
    context,
  );
  if (nodes.length === 0) return undefined;
  if (nodes.length !== 1 || typeof nodes[0] !== 'object')
    throw new Error('a root provider needs one view');
  return nodes[0];
}
// Undefined where the value draws nothing, so a template can leave the outlet out
export function drawnDescriptor(
  drawn: unknown,
  resolve?: IResolve,
  path = '',
  context?: { provide?: IProvide; projection?: IProjection },
): IDescriptor | undefined {
  if (!isDrawnElement(drawn)) return undefined;
  const { type, props, children } = drawn;
  if (isDrawnProvider(type)) return rootProvider(drawn, path, resolve, context);
  if (typeof type !== 'string') {
    if (!resolve) throw new Error('a component needs a class owner');
    return resolve(drawn, path);
  }
  const { children: inProps, ...own } = props;
  const branch = `${path}/${JSON.stringify([type, drawn.key])}`;
  const key = drawn.key == null ? undefined : branch;
  const rendered = childrenOf(children ?? inProps, branch, resolve, context);
  const slot = rendered.indexOf(PROJECTED_SLOT);
  if (slot >= 0 && context?.projection) {
    const projection = context.projection;
    projection.found = true;
    attachRef(own, projection.attach);
    const next = rendered[slot + 1];
    if (typeof next === 'object') attachRef(next.props, projection.before);
  }
  return {
    type,
    props: own,
    key,
    children: rendered.filter(
      (child): child is IDescriptor | string => child !== PROJECTED_SLOT,
    ),
  };
}

// One of the three is set: the template reads which, as a union has no key to ask for
export type IShown = {
  key: string;
  node?: IDescriptor;
  template?: TemplateRef<unknown>;
  text?: string;
};

// A name in the children can hold several views, each with its own outlet
export function shownValue(value: unknown, key = ''): IShown[] {
  if (value === null || value === undefined || typeof value === 'boolean')
    return [];
  if (Array.isArray(value)) {
    return [...indexDrawnChildren(value)].flatMap(([index, item]) =>
      shownValue(item, `${key}/${JSON.stringify(index)}`),
    );
  }
  if (typeof value === 'string' || typeof value === 'number')
    return [{ key, text: String(value) }];
  if (value instanceof TemplateRef) return [{ key, template: value }];
  const node = drawnDescriptor(value);
  if (node === undefined)
    throw new Error(
      'a child that is no element, template or text has no outlet yet',
    );
  return [{ key, node }];
}
