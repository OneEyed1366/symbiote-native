import { defineComponent } from '@vue/runtime-core';
import { StyleSheet } from "@symbiote-native/vue";
declare var __DEV__: boolean;
const UnimplementedView = defineComponent((props: any, {
  slots
}) => {
  return () => <view style={[styles.unimplementedView, props.style]}>
      {slots.default?.()}
    </view>;
}, {
  name: "UnimplementedView",
  props: ["style"]
});
const styles = StyleSheet.create({
  unimplementedView: __DEV__ ? {
    alignSelf: 'flex-start',
    borderColor: 'red',
    borderWidth: 1
  } : {}
});
export default UnimplementedView;
