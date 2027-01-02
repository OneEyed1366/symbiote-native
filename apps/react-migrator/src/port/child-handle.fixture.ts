// As a picker focuses the platform picker it draws, through the handle that one exposes
export const CHILD_HANDLE_FILES = {
  'index.tsx': [
    "import { forwardRef, useImperativeHandle, useRef, useState } from 'react';",
    "import { View } from 'react-native';",
    'type IHandle = { focus: () => void };',
    'const Drop = forwardRef<IHandle>((_props, ref) => {',
    "  const [phase, setPhase] = useState('idle');",
    "  useImperativeHandle(ref, () => ({ focus: () => setPhase('focused') }), []);",
    '  return <View testID={phase} />;',
    '});',
    'export function Picker() {',
    '  const inner = useRef<IHandle | null>(null);',
    '  return (',
    '    <View testID="open" onLayout={() => inner.current?.focus()}>',
    '      <Drop ref={inner} />',
    '    </View>',
    '  );',
    '}',
  ].join('\n'),
};

// A handle in the file says nothing of its other components
export const CHILD_HANDLE_PLAIN = {
  'index.tsx': [
    CHILD_HANDLE_FILES['index.tsx'],
    'const Plain = () => <View />;',
    'export function Holder() {',
    '  const plain = useRef(null);',
    '  return <Plain ref={plain} />;',
    '}',
  ].join('\n'),
};
