// As a picker draws one of two native specs and keeps a ref to whichever it drew
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const spec = (view: string): string =>
  [
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    "import type { ViewProps } from 'react-native';",
    'export interface NativeProps extends ViewProps {}',
    `export default codegenNativeComponent<NativeProps>('${view}');`,
  ].join('\n');

const FILES = {
  'specs/DropdownNativeComponent.ts': spec('RNCDropdown'),
  'specs/DialogNativeComponent.ts': spec('RNCDialog'),
  'index.tsx': [
    "import { useRef, type ElementRef } from 'react';",
    "import Dropdown from './specs/DropdownNativeComponent';",
    "import Dialog from './specs/DialogNativeComponent';",
    'export function Choice({ mode, log }: { mode: string; log: (line: string) => void }) {',
    '  const box = useRef<ElementRef<typeof Dropdown> | null>(null);',
    "  const Chosen = mode === 'dropdown' ? Dropdown : Dialog;",
    '  return <Chosen ref={box} onLayout={() => log(String(box.current === null))} />;',
    '}',
  ].join('\n'),
};

describe('a ref on a native view picked between specs, in a solid port', () => {
  it('takes the ref on the drawn view', () => {
    const ported = portSource('solid-chosen-view', FILES, PORT_TARGET.solid);

    expect(statusOf(ported, 'Choice')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
});
