// As `PickerIOS`: its own ref and the forwarded one merged onto an element below the root
export const MERGED_REF = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { Text, View } from 'react-native';",
    'function useBoth<T>(...refs: Array<React.Ref<T> | undefined>) {',
    '  return React.useCallback((node: T | null) => {',
    "    for (const ref of refs) if (typeof ref === 'function') ref(node);",
    '  }, refs);',
    '}',
    'export const Box = React.forwardRef<Text, { label: string }>(({ label }, ref) => {',
    '  const own = React.useRef<Text>(null);',
    '  const both = useBoth<Text>(own, ref);',
    '  React.useLayoutEffect(() => {',
    "    own.current?.setNativeProps({ nativeID: 'own' });",
    '  }, []);',
    '  return (',
    '    <View testID="outer">',
    '      <Text ref={both}>{label}</Text>',
    '    </View>',
    '  );',
    '});',
  ].join('\n'),
};
