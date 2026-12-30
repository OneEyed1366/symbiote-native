// What an element a render prop or a helper handed back is, as the descriptor the outlet draws
import { InjectionToken, TemplateRef } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import type { DescriptorOutlet } from '@symbiote-native/angular';
import { indexDrawnChildren } from './children';
import { isDrawnElement } from './ported-component';
import type { IDrawn } from './ported-component';
const KEPT_PROVIDER = Symbol.for('symbiote.migrator.kept-context-provider');
export const PROJECTED_SLOT = Symbol('projected children');
type IProjection = { attach: (node: unknown) => void; found: boolean };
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
  provide?: IProvide,
): (IDescriptor | string)[] {
  if (Array.isArray(inside)) {
    return [...indexDrawnChildren(inside)].flatMap(([key, item]) =>
      childrenOf(item, `${path}/${JSON.stringify(key)}`, resolve, provide),
    );
  }
  if (typeof inside === 'string' || typeof inside === 'number')
    return [String(inside)];
  if (isDrawnElement(inside) && isDrawnProvider(inside.type)) {
    provide?.(inside.type, inside.props.value);
    return childrenOf(
      inside.children ?? inside.props.children,
      path,
      resolve,
      provide,
    );
  }
  const element = drawnDescriptor(inside, resolve, path, provide);
  return element === undefined ? [] : [element];
}

// Undefined where the value draws nothing, so a template can leave the outlet out
export function drawnDescriptor(
  drawn: unknown,
  resolve?: IResolve,
  path = '',
  provide?: IProvide,
): IDescriptor | undefined {
  if (!isDrawnElement(drawn)) return undefined;
  const { type, props, children } = drawn;
  if (isDrawnProvider(type)) {
    provide?.(type, props.value);
    const nodes = childrenOf(
      children ?? props.children,
      path,
      resolve,
      provide,
    );
    if (nodes.length === 0) return undefined;
    if (nodes.length !== 1 || typeof nodes[0] === 'string')
      throw new Error('a root provider needs one view');
    return nodes[0];
  }
  if (typeof type !== 'string') {
    if (!resolve) throw new Error('a component needs a class owner');
    return resolve(drawn, path);
  }
  const { children: inProps, ...own } = props;
  const branch = `${path}/${JSON.stringify([type, drawn.key])}`;
  const key = drawn.key == null ? undefined : branch;
  return {
    type,
    props: own,
    key,
    children: childrenOf(children ?? inProps, branch, resolve, provide),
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
