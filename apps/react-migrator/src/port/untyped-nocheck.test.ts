import '../slow-compile.fixture';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const NOCHECK_PREFIX = '// @ts-nocheck';

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid, PORT_TARGET.react])(
  'opt-in @ts-nocheck for untyped JS/Flow on %s',
  target => {
    it('does not emit @ts-nocheck by default on @flow or plain .js files', () => {
      const port = portSource(
        `untyped-nocheck-default-${target}`,
        {
          'index.js':
            '// @flow\nimport { value } from "./helper";\nexport function read(): number { return value; }',
          'helper.js': 'export const value = "text";',
        },
        target,
      );
      const entry = readFileSync(join(port.outDir, port.entryOut), 'utf8');
      const helper = readFileSync(join(port.outDir, 'helper.js'), 'utf8');
      expect(entry).not.toContain(NOCHECK_PREFIX);
      expect(helper).not.toContain(NOCHECK_PREFIX);
      expect(typecheckPort(port.outDir, target)).not.toEqual([]);
    });

    it('emits @ts-nocheck on @flow .js (even with a sibling .d.ts) and plain .js when opted in, while keeping .public-types.d.ts and .ts checked', () => {
      const port = portSource(
        `untyped-nocheck-opt-in-${target}`,
        {
          'index.js': [
            '// @flow',
            'import { helper } from "./helper";',
            'import { typed } from "./typed";',
            'export const bad: number = helper() + typed();',
          ].join('\n'),
          'index.d.ts': [
            'export interface PublicMeta { name: string }',
            'export declare const bad: number;',
          ].join('\n'),
          'helper.js': 'export function helper() { return "text"; }',
          'typed.ts': 'export function typed(): number { return 1; }',
        },
        target,
        { nocheckUntyped: true },
      );

      const entry = readFileSync(join(port.outDir, port.entryOut), 'utf8');
      const helper = readFileSync(join(port.outDir, 'helper.js'), 'utf8');
      const typed = readFileSync(join(port.outDir, 'typed.ts'), 'utf8');
      const publicTypesPath = join(port.outDir, 'index.public-types.d.ts');

      expect(entry.startsWith(NOCHECK_PREFIX)).toBe(true);
      expect(helper.startsWith(NOCHECK_PREFIX)).toBe(true);
      expect(typed).not.toContain(NOCHECK_PREFIX);
      expect(existsSync(publicTypesPath)).toBe(true);
      expect(readFileSync(publicTypesPath, 'utf8')).not.toContain(
        NOCHECK_PREFIX,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('still type-checks .ts upstream files when opted in', () => {
      const port = portSource(
        `untyped-nocheck-ts-error-${target}`,
        {
          'index.js': '// @flow\nexport { bad } from "./typed";',
          'typed.ts': 'export const bad: number = "not a number";',
        },
        target,
        { nocheckUntyped: true },
      );
      const entry = readFileSync(join(port.outDir, port.entryOut), 'utf8');
      const typed = readFileSync(join(port.outDir, 'typed.ts'), 'utf8');
      expect(entry.startsWith(NOCHECK_PREFIX)).toBe(true);
      expect(typed).not.toContain(NOCHECK_PREFIX);
      expect(typecheckPort(port.outDir, target)).toEqual([
        expect.stringContaining('typed.ts'),
      ]);
    });
  },
);
