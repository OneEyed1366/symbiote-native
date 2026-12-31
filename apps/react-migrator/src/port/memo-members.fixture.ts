// A memo taken apart by name, as `PickerIOS` takes its `[items, selectedIndex]`
const BOX = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export const Box = ({ label }: { label: string }) => {',
  // No annotation: the pattern alone makes React's type a tuple
  '  const [upper, size] = React.useMemo(() => [label.toUpperCase(), label.length], [label]);',
  '  return <View testID="box" nativeID={upper} accessibilityLabel={size.toFixed(0)} />;',
  '};',
];

export const MEMO_BOX = { 'index.tsx': BOX.join('\n') };

// The Angular printer takes no `View` root, so its memo is read by an effect of a headless one
export const MEMO_HEADLESS = {
  'index.tsx': [
    "import * as React from 'react';",
    'export const Box = ({ label }: { label: string }) => {',
    '  const [upper, size] = React.useMemo(() => [label.toUpperCase(), label.length], [label]);',
    '  React.useEffect(() => {',
    '    upper.trim();',
    '    size.toFixed(0);',
    '  }, [upper, size]);',
    '  return null;',
    '};',
  ].join('\n'),
};

// A parent that changes the prop, which the Angular printer does not render yet
export const MEMO_MEMBERS = {
  'index.tsx': [
    ...BOX,
    'export const Parent = () => {',
    "  const [label, setLabel] = React.useState('a');",
    '  return (',
    '    <View testID="parent" onLayout={() => setLabel(\'bb\')}>',
    '      <Box label={label} />',
    '    </View>',
    '  );',
    '};',
  ].join('\n'),
};
