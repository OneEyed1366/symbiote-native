import type { VNodeChild } from '@vue/runtime-core';

export const DrawNode = ({ value }: { value?: VNodeChild }): VNodeChild =>
  value;
DrawNode.inheritAttrs = false;
