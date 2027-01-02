// As the index of `react-native-svg`: `export *` of a barrel, beside its default by name
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = {
  'numbers.ts': [
    'export const one = 1;',
    'const two = 2;',
    'export { two as default };',
  ].join('\n'),
  'barrel.ts': [
    "export * from './numbers';",
    "export { default } from './numbers';",
  ].join('\n'),
  'index.ts': [
    "export * from './barrel';",
    "export { default } from './barrel';",
  ].join('\n'),
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid])(
  '`export *` in a %s port',
  target => {
    it('leaves the default to the line that names it', async () => {
      const ported = portSource(`export-all-${target}`, SOURCE, target);

      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const port: object = await import(
        /* @vite-ignore */ `${ported.outDir}/index.ts`
      );
      expect({ ...port }).toEqual({ one: 1, default: 2 });
    });
  },
);
