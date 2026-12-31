// A ref provider with rest attrs must land after its binding, not shifted by attrs unshift
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('vue-tsx provider ordering with rest props', () => {
  it('emits Context.provide after the computed contextValue declaration', () => {
    const port = portSource(
      'vue-tsx-provide-order',
      {
        'context.ts': [
          "import { createContext } from 'react';",
          'export const ToolbarContext = createContext({ active: false });',
        ].join('\n'),
        'index.tsx': [
          "import { useMemo } from 'react';",
          "import type { ViewProps } from 'react-native';",
          "import { ToolbarContext } from './context';",
          'export function Toolbar({ testID, ...rest }: ViewProps & { active?: boolean }) {',
          '  const contextValue = useMemo(() => ({ active: Boolean(rest.active) }), [rest.active]);',
          '  return (',
          '    <ToolbarContext.Provider value={contextValue}>',
          '      <view testID={testID} {...rest} />',
          '    </ToolbarContext.Provider>',
          '  );',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.vueTsx,
    );

    const code = readFileSync(join(port.outDir, 'index.tsx'), 'utf8');
    const decl = code.indexOf('const contextValue');
    const provide = code.indexOf('ToolbarContext.provide(contextValue)');
    expect(decl).toBeGreaterThan(-1);
    expect(provide).toBeGreaterThan(decl);
    expect(typecheckPort(port.outDir, PORT_TARGET.vueTsx)).toEqual([]);
  });
});
