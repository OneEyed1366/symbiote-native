// Every runtime export of upstream is called by a scenario, read from a coverage report
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { calledExports } from './called-exports';

const SCRATCH = fileURLToPath(new URL('../../.ports/called', import.meta.url));

const FILES = {
  'index.ts':
    "export * from './thing';\nexport type { IThing } from './thing';",
  'thing.ts': [
    'export type IThing = { on: boolean };',
    'export function ran() {}',
    'export const idle = () => [1].map((each) => each);',
    'export enum Level { low }',
  ].join('\n'),
};

function upstream(name: string, files: Record<string, string> = FILES): string {
  const dir = join(SCRATCH, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [file, code] of Object.entries(files))
    writeFileSync(join(dir, file), code);
  return dir;
}

// An entry as the v8 provider writes it: 1-based line, 0-based column
const startOf = (line: number, column: number) => ({
  decl: { start: { line, column } },
});

describe('called exports', () => {
  it('names the functions no scenario ran, and the values that cannot be called', () => {
    const dir = upstream('counted');
    const coverage = {
      [join(dir, 'thing.ts')]: {
        fnMap: {
          '0': startOf(2, 16),
          '1': startOf(3, 20),
          '2': startOf(3, 34),
        },
        // The callback inside `idle` ran, which says nothing about `idle` itself
        f: { '0': 2, '1': 0, '2': 4 },
      },
    };

    expect(calledExports(join(dir, 'index.ts'), coverage)).toEqual({
      called: ['ran'],
      uncalled: ['idle'],
      uncountable: ['Level'],
    });
  });

  // A class is often the whole of a package, as `Asset` is
  it('counts the public methods of an exported class one by one', () => {
    const dir = upstream('class', {
      'index.ts': "export * from './thing';",
      'thing.ts': [
        'export class Thing {',
        '  static load() {}',
        '  read() {}',
        '  private cache() {}',
        '  #hidden() {}',
        '}',
        'export class Bare {}',
      ].join('\n'),
    });
    const coverage = {
      [join(dir, 'thing.ts')]: {
        fnMap: { '0': startOf(2, 9), '1': startOf(3, 6) },
        f: { '0': 1, '1': 0 },
      },
    };

    expect(calledExports(join(dir, 'index.ts'), coverage)).toEqual({
      called: ['Thing.load'],
      uncalled: ['Thing.read'],
      uncountable: ['Bare'],
    });
  });

  it('refuses a report that lacks a file declaring an export', () => {
    const dir = upstream('unreported');

    expect(() => calledExports(join(dir, 'index.ts'), {})).toThrow(
      /^no coverage of .*thing\.ts$/,
    );
  });
});
