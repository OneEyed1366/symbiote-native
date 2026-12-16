// As the PEG parsers of `react-native-svg`: JavaScript that ships its own types
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const PARSER = [
  'function peg$SyntaxError(message) { this.message = message; }',
  'function peg$subclass(child) { function ctor() { this.constructor = child; } return ctor; }',
  'export function parse(input) {',
  "  return input.split(',').map(Number);",
  '}',
].join('\n');

const SOURCE = {
  'parser.js': PARSER,
  'parser.d.ts': 'export function parse(input: string): number[];\n',
  'index.ts': [
    "import { parse } from './parser';",
    'export const sum = (input: string): number => parse(input).reduce((total, n) => total + n, 0);',
  ].join('\n'),
};

// As `index.js` of datetimepicker: typed as well, yet it reaches other files, so it is ported
const REACHING = {
  'name.ts': "export const name = 'a';",
  'index.js': [
    "import { name } from './name';",
    'export const greet = () => `hi ${name}`;',
  ].join('\n'),
  'index.d.ts': 'export declare const greet: () => string;\n',
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid])(
  'typed JavaScript in a %s port',
  target => {
    it('is ported where it imports', () => {
      const ported = portSource(
        `typed-js-reaching-${target}`,
        REACHING,
        target,
      );

      expect(existsSync(join(ported.outDir, 'index.js'))).toBe(false);
      expect(existsSync(join(ported.outDir, 'index.ts'))).toBe(true);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('is carried as it is, beside its types', async () => {
      const ported = portSource(`typed-js-${target}`, SOURCE, target);

      expect(readFileSync(join(ported.outDir, 'parser.js'), 'utf8')).toBe(
        PARSER,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const port: { sum: (input: string) => number } = await import(
        /* @vite-ignore */ `${ported.outDir}/index.ts`
      );
      expect(port.sum('1,2,3')).toBe(6);
    });
  },
);
