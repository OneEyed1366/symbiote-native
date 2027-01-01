import { NativeView } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import '../fabric/DefsNativeComponent';
const RNSVGDefs = "RNSVGDefs";
const Defs = (props: {} & {
  children?: JSX.Element;
}) => {
  return <NativeView view={RNSVGDefs}>{props.children}</NativeView>;
};
export default Defs;
