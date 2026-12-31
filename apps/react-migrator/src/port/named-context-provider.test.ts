import '../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const files = {
  'index.ts': "export { Wrapper } from './Wrapper';",
  'ctx.ts': `
    import { createContext } from 'react';
    export type CtxValue = { active: boolean };
    export const SampleContext = createContext<CtxValue | null>(null);
  `,
  'Wrapper.tsx': `
    import React, { useMemo } from 'react';
    import { View } from 'react-native';
    import { SampleContext } from './ctx';

    export function Wrapper({ children }: { children?: React.ReactNode }) {
      const value = useMemo(() => ({ active: true }), []);
      return (
        <SampleContext value={value}>
          <View>{children}</View>
        </SampleContext>
      );
    }
  `,
};

const targets = [
  {
    target: PORT_TARGET.svelte,
    file: 'Wrapper.svelte',
    needle: 'SampleContext.provide',
  },
  {
    target: PORT_TARGET.solid,
    file: 'Wrapper.tsx',
    needle: '<SampleContext.Provider',
  },
  {
    target: PORT_TARGET.vueSfc,
    file: 'Wrapper.vue',
    needle: 'SampleContext.provide',
  },
  {
    target: PORT_TARGET.vueTsx,
    file: 'Wrapper.tsx',
    needle: 'SampleContext.provide',
  },
  {
    target: PORT_TARGET.angular,
    file: 'Wrapper.ts',
    needle: 'SampleContext.provide',
  },
] as const;

describe('named-imported React 19 context providers', () => {
  it.each(targets)(
    'lowers <SampleContext value={...}> to $needle on $target',
    ({ target, file, needle }) => {
      const ported = portSource(
        `named-context-provider-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'Wrapper')).toBe('ported');
      const code = readFileSync(join(ported.outDir, file), 'utf8');
      expect(code).toContain(needle);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
});
