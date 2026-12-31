import { StyleSheet } from "@symbiote-native/solid";
declare const __DEV__: boolean;
const UnimplementedView = (props: any) => {
  return <view style={[styles.unimplementedView, props.style]}>
      {props.children}
    </view>;
};
const styles = StyleSheet.create({
  unimplementedView: __DEV__ ? {
    alignSelf: 'flex-start',
    borderColor: 'red',
    borderWidth: 1
  } : {}
});
export default UnimplementedView;
