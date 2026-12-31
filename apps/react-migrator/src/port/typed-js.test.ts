// As the PEG parsers of `react-native-svg`: JavaScript that ships its own types
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { missingExports } from '../oracle/surface';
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

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid, PORT_TARGET.react])(
  'typed JavaScript in a %s port',
  target => {
    it('checks a named export of a default object against the public declaration', () => {
      const { outDir } = portSource(
        `typed-js-named-object-${target}`,
        {
          'index.js':
            "import picker from './picker'; export { picker as open };",
          'index.d.ts': 'export declare const open: { pick(): string | null };',
          'picker.js':
            '// @flow\nfunction pick(): ?string { return null; }\nexport default { pick };',
        },
        target,
      );
      writeFileSync(
        join(outDir, 'consumer.ts'),
        [
          "import { open } from './index';",
          'export const result: string | null = open.pick();',
        ].join('\n'),
      );
      expect(typecheckPort(outDir, target)).toEqual([
        expect.stringMatching(/picker.ts.*undefined/),
      ]);
    });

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

    it('preserves declaration-only public types when JavaScript imports another module', () => {
      const source = {
        ...REACHING,
        'index.d.ts':
          'export declare const greet: () => string; export interface Options { name: string }',
      };
      const ported = portSource(
        `typed-js-public-types-${target}`,
        source,
        target,
      );
      const upstream = join(ported.outDir, '../in/index.js');
      const copy = join(ported.outDir, ported.entryOut);

      expect(missingExports(upstream, copy, target)).toEqual([]);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('checks a default object against its public type and exposes that contract', async () => {
      const ported = portSource(
        `typed-js-default-${target}`,
        {
          'index.js':
            "import { name } from './name'; export default { greet: () => name };",
          'name.ts': REACHING['name.ts'],
          'index.d.ts':
            'declare const api: { greet(prefix?: string): string }; export default api;',
        },
        target,
      );
      writeFileSync(
        join(ported.outDir, 'consumer.ts'),
        [
          "import api from './index';",
          "export const message = api.greet('hi');",
          '// @ts-expect-error The public parameter only accepts strings',
          'api.greet(1);',
        ].join('\n'),
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = await import(
        /* @vite-ignore */ join(ported.outDir, ported.entryOut)
      );
      expect(entry.default.greet('hi')).toBe('a');
    });

    it('reports incompatible implementations of a declared default object', () => {
      const ported = portSource(
        `typed-js-default-invalid-${target}`,
        {
          'index.js': "import { name } from './name'; export default { name };",
          'name.ts': REACHING['name.ts'],
          'index.d.ts':
            'declare const api: { name: number }; export default api;',
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target).join('\n')).toContain(
        "not assignable to type 'number'",
      );
    });

    it('preserves a declared class as an importable type', () => {
      const source = {
        ...REACHING,
        'index.d.ts': 'export declare class Stream { read(): string }',
      };
      const ported = portSource(
        `typed-js-class-type-${target}`,
        source,
        target,
      );
      writeFileSync(
        join(ported.outDir, 'consumer.ts'),
        "import type { Stream } from './index'; export const read = (stream: Stream) => stream.read();",
      );

      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('combines direct class re-exports with declaration-only public types', () => {
      const ported = portSource(
        `typed-js-direct-${target}`,
        {
          'index.js':
            "export { default as Response, Failure } from './response';",
          'index.d.ts': [
            'export declare class Response { read(): string }',
            'export declare class Failure { code: number }',
            'export interface Options { name: string }',
          ].join('\n'),
          'response.js': [
            "export default class Result { read() { return 'ok'; } }",
            'export class Failure { code = 1; }',
          ].join('\n'),
        },
        target,
      );
      writeFileSync(
        join(ported.outDir, 'consumer.ts'),
        [
          "import { Response, Failure, type Options } from './index';",
          'const response: Response = new Response();',
          'const failure: Failure = new Failure();',
          'export const options: Options = { name: response.read() };',
          'export const code: number = failure.code;',
        ].join('\n'),
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('keeps a re-exported class bound to its source when public types exist', async () => {
      const ported = portSource(
        `typed-js-live-class-${target}`,
        {
          'index.js':
            "export { Current as Response, replace } from './response';",
          'index.d.ts': [
            'export declare class Response { statusCode: number }',
            'export declare function replace(): void;',
          ].join('\n'),
          'response.js': [
            'export let Current = class Original { statusCode = 200; };',
            'export function replace() {',
            '  Current = class Replacement { statusCode = 201; };',
            '}',
          ].join('\n'),
        },
        target,
      );
      writeFileSync(
        join(ported.outDir, 'consumer.ts'),
        [
          "import { Response } from './index';",
          'const read = (value: Response): number => value.statusCode;',
          'export const status = read(new Response());',
        ].join('\n'),
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = await import(
        /* @vite-ignore */ `${ported.outDir}/${ported.entryOut}`
      );
      const original = entry.Response;
      entry.replace();
      expect(entry.Response).not.toBe(original);
      expect(new entry.Response().constructor.name).toBe('Replacement');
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
