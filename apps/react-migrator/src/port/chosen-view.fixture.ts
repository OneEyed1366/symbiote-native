// As a picker draws one of two native views and sends commands to the one it drew
const spec = (viewName: string): string =>
  [
    "import type { HostComponent, ViewProps } from 'react-native';",
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    "import codegenNativeCommands from 'react-native/Libraries/Utilities/codegenNativeCommands';",
    'export interface NativeProps extends ViewProps {}',
    'export interface NativeCommands {',
    '  focus: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;',
    '}',
    'export const Commands = codegenNativeCommands<NativeCommands>({',
    "  supportedCommands: ['focus'],",
    '});',
    `export default codegenNativeComponent<NativeProps>('${viewName}');`,
  ].join('\n');

// As a web view lets its caller put another native view under the same JavaScript
export const OVERRIDDEN_VIEW = {
  'DropNativeComponent.ts': spec('RNTDrop'),
  'types.ts': [
    "import type Drop from './DropNativeComponent';",
    'export interface IConfig {',
    '  component?: typeof Drop;',
    '}',
  ].join('\n'),
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    "import Drop, { Commands } from './DropNativeComponent';",
    "import type { IConfig } from './types';",
    'export function Overridable({ config }: { config?: IConfig }) {',
    '  const boxRef = React.useRef(null);',
    '  const Chosen = (config?.component as typeof Drop | undefined) || Drop;',
    '  const focus = () => {',
    '    if (boxRef.current !== null) Commands.focus(boxRef.current);',
    '  };',
    '  return (',
    '    <View testID="outer" onLayout={focus}>',
    '      <Chosen ref={boxRef} testID="chosen" />',
    '    </View>',
    '  );',
    '}',
  ].join('\n'),
};

export const CHOSEN_VIEW = {
  'DropNativeComponent.ts': spec('RNTDrop'),
  'DialogNativeComponent.ts': spec('RNTDialog'),
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    "import Drop, { Commands as DropCommands } from './DropNativeComponent';",
    "import Dialog, { Commands as DialogCommands } from './DialogNativeComponent';",
    'export function Chooser({ isDrop }: { isDrop: boolean }) {',
    '  const boxRef = React.useRef(null);',
    '  const Chosen = isDrop ? Drop : Dialog;',
    '  const focus = () => {',
    '    if (boxRef.current === null) return;',
    '    if (isDrop) DropCommands.focus(boxRef.current);',
    '    else DialogCommands.focus(boxRef.current);',
    '  };',
    '  return (',
    '    <View testID="outer" onLayout={focus}>',
    '      <Chosen ref={boxRef} testID="chosen" />',
    '    </View>',
    '  );',
    '}',
  ].join('\n'),
};
