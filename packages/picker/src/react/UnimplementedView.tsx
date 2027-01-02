'use strict';

import * as React from 'react';
import { StyleSheet } from "@symbiote-native/react";
declare const __DEV__: boolean;
const UnimplementedView = (props: any): React.ReactNode => {
  return React.createElement('view', { style: [styles.unimplementedView, props.style] }, props.children);
};
const styles = StyleSheet.create({
  unimplementedView: __DEV__ ? {
    alignSelf: 'flex-start',
    borderColor: 'red',
    borderWidth: 1
  } : {}
});
export default UnimplementedView;
