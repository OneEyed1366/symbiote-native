import { Children } from './children';
import { cloneElement } from './children';
import { drawData } from './ported-component';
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
