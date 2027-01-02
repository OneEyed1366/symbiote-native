// The host element a list renders: the scroll tag, or a plain view when it is nested in a list

import {
  cloneElement,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import type { ISymbioteNode } from '@symbiote-native/engine';
import type {
  IAccessibilityProps,
  IAriaProps,
  IListNesting,
} from '@symbiote-native/components';
import type { IListConfig } from './list-config';
import { refreshControlOf, type IScrollTagProps } from './list-scroll-props';
import { VirtualizedListScopeProvider } from './nested-scope';
import type { IScrollComponentProps } from './virtualized-list-props';

export type IListHostArgs<ItemT> = {
  config: IListConfig<ItemT>;
  nesting: IListNesting<ItemT>;
  scrollProps: IScrollTagProps;
  accessibilityRest: IAccessibilityProps & IAriaProps;
  nodeRef: RefObject<ISymbioteNode | null>;
  children: ReactNode[];
};

function isScrollTagElement(element: ReactElement): boolean {
  return (
    element.type === 'scroll-view' || element.type === 'horizontal-scroll-view'
  );
}

// Keep a leading `refresh-control` element when `cloneElement` replaces a direct scroll tag's rows
function refreshChildOf(element: ReactElement): ReactElement | undefined {
  const props = element.props;
  if (typeof props !== 'object' || props === null || !('children' in props)) {
    return undefined;
  }
  const raw = props.children;
  const first = Array.isArray(raw) ? raw[0] : raw;
  return isValidElement(first) && first.type === 'refresh-control'
    ? first
    : undefined;
}

// The scroll TAG, not a wrapper: the engine builds the content node, `ref` hands back the engine
// node that `buildScrollViewHandle` drives. A custom `renderScrollComponent` gets `scrollProps`
// and `refreshControl`, then receives `ref` and rows via `cloneElement`
function scrollTagOf<ItemT>(args: IListHostArgs<ItemT>): ReactElement {
  const { config, scrollProps, nodeRef, children } = args;
  const refreshControl = refreshControlOf(config);
  if (config.renderScrollComponent === undefined) {
    return createElement(
      config.horizontal ? 'horizontal-scroll-view' : 'scroll-view',
      { ...scrollProps, ref: nodeRef },
      refreshControl,
      ...children,
    );
  }
  const componentProps: IScrollComponentProps = {
    ...scrollProps,
    ...(config.horizontal ? { horizontal: true } : {}),
    ...(refreshControl === undefined ? {} : { refreshControl }),
  };
  const rendered = config.renderScrollComponent(componentProps);
  if (isScrollTagElement(rendered)) {
    return cloneElement(
      rendered,
      { ref: nodeRef },
      refreshChildOf(rendered),
      ...children,
    );
  }
  return cloneElement(rendered, { ref: nodeRef }, ...children);
}

// The list above scrolls, so RN renders a `View` with no content container
function nestedViewOf<ItemT>(args: IListHostArgs<ItemT>): ReactElement {
  const { scrollProps, accessibilityRest, nodeRef, children } = args;
  return createElement(
    'view',
    {
      ...accessibilityRest,
      style: scrollProps.style,
      onLayout: scrollProps.onLayout,
      ref: nodeRef,
    },
    ...children,
  );
}

export function listHostOf<ItemT>(args: IListHostArgs<ItemT>): ReactElement {
  const { nesting } = args;
  return createElement(
    VirtualizedListScopeProvider,
    { scope: nesting.scope },
    nesting.isNested ? nestedViewOf(args) : scrollTagOf(args),
  );
}
