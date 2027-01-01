// What an element a render prop or a helper handed back is, as the descriptor the outlet draws
import { TemplateRef } from '@angular/core';
import type { DescriptorOutlet } from '@symbiote-native/angular';
import { indexDrawnChildren } from '@symbiote-native/engine/port-runtime';
import { isDrawnElement } from '@symbiote-native/engine/port-runtime';
import type { IDrawn } from '@symbiote-native/engine/port-runtime';

type IResolve = (element: IDrawn, path: string) => IDescriptor | undefined;

type IDescriptor = DescriptorOutlet['node'];

// A text child is a string, an element is data, and what draws nothing is left out
function childrenOf(
  inside: unknown,
  path: string,
  resolve?: IResolve,
): (IDescriptor | string)[] {
  if (Array.isArray(inside)) {
    return [...indexDrawnChildren(inside)].flatMap(([key, item]) =>
      childrenOf(item, `${path}/${JSON.stringify(key)}`, resolve),
    );
  }
  if (typeof inside === 'string' || typeof inside === 'number')
    return [String(inside)];
  const element = drawnDescriptor(inside, resolve, path);
  return element === undefined ? [] : [element];
}

// Undefined where the value draws nothing, so a template can leave the outlet out
export function drawnDescriptor(
  drawn: unknown,
  resolve?: IResolve,
  path = '',
): IDescriptor | undefined {
  if (!isDrawnElement(drawn)) return undefined;
  const { type, props, children } = drawn;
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
    children: childrenOf(children ?? inProps, branch, resolve),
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
