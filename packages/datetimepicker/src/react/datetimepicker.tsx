import React from 'react';
import { Platform } from "@symbiote-native/react";
import type { BaseProps } from '../core/types';
export default function DateTimePicker(_props: BaseProps): null {
  React.useEffect(() => {
    console.warn(`DateTimePicker is not supported on: ${Platform.OS}`);
  }, []);
  return null;
}
