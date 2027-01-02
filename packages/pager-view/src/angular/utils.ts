import { Children } from '@symbiote-native/engine/port-runtime';
import { cloneElement } from '@symbiote-native/engine/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import { StyleSheet } from '@symbiote-native/angular';
export const childrenWithOverriddenStyle = (
  children?: unknown,
  pageMargin = 0,
) => {
  return Children.map(children, child => {
    if (child == null) {
      return null;
    }
    const element = child as {
      props: any;
    };
    return drawData({
      type: 'view',
      props: {
        style: [
          StyleSheet.absoluteFill,
          {
            marginHorizontal: pageMargin / 2,
          },
        ],
        collapsable: false,
      },
      children: cloneElement(element, {
        style: [element.props.style, StyleSheet.absoluteFill],
      }),
    });
  });
};
