// An effect writes to a native node: on mount, and again for a node a state change brings in
export const NATIVE_WRITES = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'export const Box = () => {',
    '  const outer = React.useRef<View>(null);',
    '  const late = React.useRef<View>(null);',
    '  const [isShown, setShown] = React.useState(false);',
    '  React.useEffect(() => {',
    "    outer.current?.setNativeProps({ nativeID: 'mounted' });",
    '  }, []);',
    '  React.useEffect(() => {',
    "    late.current?.setNativeProps({ nativeID: 'shown' });",
    '  }, [isShown]);',
    '  React.useEffect(() => {',
    // Outside React and Vue only a state the run really reads brings a depless effect back
    "    const hint = isShown ? 'every' : 'none';",
    '    late.current?.setNativeProps({ accessibilityHint: hint });',
    '  });',
    '  return (',
    '    <View ref={outer} testID="outer" onLayout={() => setShown(true)}>',
    '      {isShown ? <View ref={late} testID="late" /> : null}',
    '    </View>',
    '  );',
    '};',
  ].join('\n'),
};
