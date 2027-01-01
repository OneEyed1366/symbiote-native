import { defineComponent, h } from '@vue/runtime-core';
import PickerIOSItem from './UnimplementedView';
const PickerIOS = defineComponent((_props) => {
  return () => h(PickerIOSItem);
}, {
  name: "PickerIOS",
  props: []
});
export { PickerIOSItem };
export default PickerIOS;
