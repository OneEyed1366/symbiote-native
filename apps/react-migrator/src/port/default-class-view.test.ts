// As an SVG element is a default exported class that draws one native view around its children
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'DefsNativeComponent.ts': [
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    "import type { ViewProps } from 'react-native';",
    'export interface NativeProps extends ViewProps {}',
    "export default codegenNativeComponent<NativeProps>('RNSVGDefs');",
  ].join('\n'),
  'index.tsx': [
    "import * as React from 'react';",
    "import { Component } from 'react';",
    "import RNSVGDefs from './DefsNativeComponent';",
    'export default class Defs extends Component<React.PropsWithChildren> {',
    "  static displayName = 'Defs';",
    '  render() {',
    '    return <RNSVGDefs>{this.props.children}</RNSVGDefs>;',
    '  }',
    '}',
  ].join('\n'),
};

describe('a default exported class that draws a native view, in an angular port', () => {
  it('is the default export of the port', () => {
    const ported = portSource('default-class-view', FILES, PORT_TARGET.angular);

    expect(statusOf(ported, 'Defs')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
