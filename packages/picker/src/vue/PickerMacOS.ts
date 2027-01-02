import { defineComponent, h } from '@vue/runtime-core';
import UnimplementedView from './UnimplementedView';
const PickerMacOS = defineComponent((_props: Record<string, never>) => {
  return () => h(UnimplementedView);
}, {
  name: "PickerMacOS",
  props: []
});
export default PickerMacOS;
export { UnimplementedView };
