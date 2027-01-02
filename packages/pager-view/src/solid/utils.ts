import { Children } from '@symbiote-native/engine/port-runtime';
import { DrawNode } from '@symbiote-native/solid/port-runtime';
import { cloneElement } from '@symbiote-native/engine/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { StyleSheet } from '@symbiote-native/solid';
export const childrenWithOverriddenStyle = (
  children?: JSX.Element,
  pageMargin = 0,
) => {
  return DrawNode(() =>
    Children.map(children, child => {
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
    }),
  );
};
