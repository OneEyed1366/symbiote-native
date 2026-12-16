// As `PickerIOS`: a component draws what the props of its children say, and has none of them drawn
const list = (reads: string[]) => [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export const Item = (_props: { label: string }) => null;',
  'export const List = ({ children }: { children?: React.ReactNode }) => {',
  ...reads,
  '};',
];

export const CHILD_LABELS = {
  'index.tsx': [
    ...list([
      '  const labels = React.useMemo(() => {',
      '    const found = React.Children.toArray<React.ReactElement<{ label: string }>>(children);',
      '    return found.map(child => child.props.label);',
      '  }, [children]);',
      '  return <View testID="list" accessibilityLabel={labels.join(\',\')} />;',
    ]),
    'export const App = () => {',
    '  const [isGrown, setGrown] = React.useState(false);',
    '  return (',
    '    <View testID="app" onLayout={() => setGrown(true)}>',
    '      <List>',
    '        <Item label="a" />',
    '        {isGrown ? <Item label="b" /> : null}',
    '      </List>',
    '    </View>',
    '  );',
    '};',
  ].join('\n'),
};

export const STATIC_CHILD_LABELS = {
  'index.tsx': CHILD_LABELS['index.tsx'].replace(
    'export const Item = (_props: { label: string }) => null;',
    `
    class Item extends React.Component<{ label: string }> {
      render(): React.ReactNode { throw null; }
    }
    export class StaticMenu extends React.Component {
      static Item = Item;
      render() { return <View />; }
    }
  `,
  ),
};

// An element typed in the component's own props, where the target's type needs an import
export const ELEMENT_PROP = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'export const Slot = ({ badge }: { badge?: React.ReactElement }) => (',
    '  <View testID="slot" accessible={badge !== undefined} />',
    ');',
  ].join('\n'),
};

// A script read of `children` with no `Children` call, which every slot can answer
export const CHILD_PRESENCE = {
  'index.tsx': list([
    '  const hasItems = children !== undefined;',
    '  return <View testID="list" accessible={hasItems} />;',
  ]).join('\n'),
};
