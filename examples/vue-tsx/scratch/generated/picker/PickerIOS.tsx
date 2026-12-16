import { defineComponent } from '@vue/runtime-core';
import PickerIOSItem from './UnimplementedView';
const PickerIOS = defineComponent((props, {
  slots
}) => {
  return () => <PickerIOSItem />;
}, {
  name: "PickerIOS",
  props: []
});
export { PickerIOSItem };
export default PickerIOS;
