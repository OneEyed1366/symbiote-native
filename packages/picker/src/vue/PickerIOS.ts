import { defineComponent, h } from '@vue/runtime-core';
import PickerIOSItem from './UnimplementedView';
const PickerIOS = defineComponent((props, {
  slots
}) => {
  return () => h(PickerIOSItem);
}, {
  name: "PickerIOS",
  props: []
});
export { PickerIOSItem };
export default PickerIOS;
