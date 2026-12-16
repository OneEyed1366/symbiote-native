// As a web view holds its parts in locals, one of them there only in some state
export const HELD_MARKUP = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'export const Box = () => {',
    '  const [isOn, setOn] = React.useState(false);',
    '  const head = <View testID="head" />;',
    '  const extra = isOn ? <View testID="extra" /> : null;',
    '  return (',
    '    <View testID="outer" onLayout={() => setOn(true)}>',
    '      {head}',
    '      {extra}',
    '    </View>',
    '  );',
    '};',
  ].join('\n'),
};
