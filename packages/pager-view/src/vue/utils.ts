import { Children } from '@symbiote-native/vue/port-runtime';
import { cloneElement } from '@symbiote-native/vue/port-runtime';
import { h } from '@vue/runtime-core';
import type { VNodeChild } from '@vue/runtime-core';
import { StyleSheet } from '@symbiote-native/vue';
export const childrenWithOverriddenStyle = (
  children?: VNodeChild,
  pageMargin = 0,
) => {
  return Children.map(children, child => {
    if (child == null) {
      return null;
    }
    const element = child;
    return h(
      'view',
      {
        style: [
          StyleSheet.absoluteFill,
          {
            marginHorizontal: pageMargin / 2,
          },
        ],
        collapsable: false,
      },
      [
        cloneElement(element, {
          style: [element.props.style, StyleSheet.absoluteFill],
        }),
      ],
    );
  });
};
