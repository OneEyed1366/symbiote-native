import { Children } from './children';
import { DrawNode } from './draw-node';
import { cloneElement } from './children';
import { drawData } from './ported-component';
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
