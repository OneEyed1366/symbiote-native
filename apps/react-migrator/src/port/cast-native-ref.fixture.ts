// The shape of Pressable's codegen native view taking a cast forwarded ref
export const castNativeRef = (
  ref = 'ref as React.Ref<React.ComponentRef<typeof NativeButton>>',
): Record<string, string> => ({
  'NativeButton.ts': [
    "import type { ViewProps } from 'react-native';",
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    'export interface NativeProps extends ViewProps { label?: string }',
    "export default codegenNativeComponent<NativeProps>('RNGestureHandlerButton');",
  ].join('\n'),
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    "import NativeButton from './NativeButton';",
    'export const Pressable = React.forwardRef((props: { label?: string }, ref) => (',
    `  <View><NativeButton {...props} ref={${ref}} /></View>`,
    '));',
  ].join('\n'),
});
