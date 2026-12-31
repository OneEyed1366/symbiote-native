// As a web view draws the caller's native view or its own spec
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'specs/WebNativeComponent.ts': [
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    "import type { ViewProps } from 'react-native';",
    'export interface NativeProps extends ViewProps {}',
    "export default codegenNativeComponent<NativeProps>('RNCWeb');",
  ].join('\n'),
  'index.tsx': [
    "import Web from './specs/WebNativeComponent';",
    'export function Browser({ component, testID }: { component?: string; testID: string }) {',
    '  const Chosen = component || Web;',
    '  return <Chosen testID={testID} />;',
    '}',
  ].join('\n'),
};

describe('a native view picked between a name and a spec, in a svelte port', () => {
  it('draws the picked view', () => {
    const ported = portSource('svelte-chosen-view', FILES, PORT_TARGET.svelte);

    expect(statusOf(ported, 'Browser')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });
});
