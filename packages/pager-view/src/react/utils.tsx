import React, { Children, createElement, type ReactNode } from 'react';
import { StyleSheet } from "@symbiote-native/react";
export const childrenWithOverriddenStyle = (children?: ReactNode, pageMargin = 0) => {
  return Children.map(children, child => {
    if (child == null) {
      return null;
    }
    const element = child as React.ReactElement<{ style?: unknown }>;
    return createElement(
      'view',
      {
        style: [StyleSheet.absoluteFill, { marginHorizontal: pageMargin / 2 }],
        collapsable: false,
      },
      React.cloneElement(element, {
        style: [element.props.style, StyleSheet.absoluteFill],
      }),
    );
  });
};
