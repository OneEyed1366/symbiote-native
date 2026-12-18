import { defineComponent } from '@vue/runtime-core';
import UnimplementedView from './UnimplementedView';
const PickerMacOS = defineComponent((props: {}, {
  slots
}) => {
  return () => <UnimplementedView />;
}, {
  name: "PickerMacOS",
  props: []
});
export default PickerMacOS;
export { UnimplementedView };
