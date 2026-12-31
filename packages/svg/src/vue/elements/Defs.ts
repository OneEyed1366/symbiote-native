import { defineComponent, h } from '@vue/runtime-core';
import '../fabric/DefsNativeComponent';
const RNSVGDefs = "RNSVGDefs";
const Defs = defineComponent((props: {}, {
  slots
}) => {
  return () => h(RNSVGDefs, {}, [slots.default?.()]);
}, {
  name: "Defs",
  props: []
});
export default Defs;
