import { defineComponent, h } from '@vue/runtime-core';

export const NativeView = defineComponent({
  inheritAttrs: false,
  props: {
    view: { required: true },
    hostRef: Function,
  },
  setup(props, { attrs, slots }) {
    return () => {
      if (typeof props.view === 'string')
        return h(
          props.view,
          { ...attrs, ref: (node: unknown) => props.hostRef?.(node) },
          slots,
        );
      if (typeof props.view === 'function') return props.view();
      return null;
    };
  },
});
