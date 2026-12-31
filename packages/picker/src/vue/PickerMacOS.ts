import { defineComponent, h } from '@vue/runtime-core';
import UnimplementedView from './UnimplementedView';
const PickerMacOS = defineComponent((props: Record<string, never>, {
  slots
}) => {
  return () => h(UnimplementedView);
}, {
  name: "PickerMacOS",
  props: []
});
export default PickerMacOS;
export { UnimplementedView };
