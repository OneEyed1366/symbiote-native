// Every export of upstream, a type as much as a value, is in the generated copy
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { declaringFiles, missingExports, strayExports } from './surface';

const SCRATCH = fileURLToPath(new URL('../../.ports/surface', import.meta.url));

function entryOf(name: string, files: Record<string, string>): string {
  const dir = join(SCRATCH, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [file, code] of Object.entries(files))
    writeFileSync(join(dir, file), code);
  return join(dir, 'index.ts');
}

const UPSTREAM = {
  'index.ts': [
    "export * from './types';",
    "export type { Subscription } from 'not-installed';",
    'export function useThing() {}',
    'export const isThing = true;',
  ].join('\n'),
  'types.ts': 'export type ThingState = { on: boolean };',
};

describe('surface check', () => {
  it('compares exports from a JavaScript package entry', () => {
    const upstream = entryOf('javascript-upstream', {
      'index.js': 'export const fetch = () => 1; export default fetch;',
    }).replace(/index\.ts$/, 'index.js');
    const copy = entryOf('javascript-copy', {
      'index.ts': 'export default function fetch() {}',
    });

    expect(missingExports(upstream, copy, 'solid')).toEqual(['fetch']);
  });

  it('checks both JavaScript exports and adjacent public declarations', () => {
    const upstream = entryOf('declaration-upstream', {
      'index.js': 'export const fetch = () => 1; export const runtimeOnly = 1;',
      'index.d.ts':
        'export declare const fetch: () => number; export interface Options { path: string }',
    }).replace(/index\.ts$/, 'index.js');
    const copy = entryOf('declaration-copy', {
      'index.ts': 'export const fetch = () => 1;',
    });

    expect(missingExports(upstream, copy, 'solid')).toEqual([
      'Options',
      'runtimeOnly',
    ]);
  });

  it('names each upstream export the copy lacks, through `export *` too', () => {
    const upstream = entryOf('lacks-upstream', UPSTREAM);
    const copy = entryOf('lacks-copy', {
      'index.ts': 'export const isThing = true;',
    });

    expect(missingExports(upstream, copy, 'solid')).toEqual([
      'Subscription',
      'ThingState',
      'useThing',
    ]);
  });

  it('says which file declares each export, however far it is re-exported', () => {
    const entry = entryOf('declaring', {
      'index.ts': "export * from './hooks';\nexport { Thing } from './thing';",
      'hooks.ts': 'export function useThing() {}',
      'thing.ts': 'export class Thing {}',
    });
    const dir = entry.slice(0, -'/index.ts'.length);

    expect(declaringFiles(entry)).toEqual({
      useThing: `${dir}/hooks`,
      Thing: `${dir}/thing`,
    });
  });

  it('names the file beside the entry that exports what the entry does not', () => {
    const entry = entryOf('stray', {
      'index.ts': "export { Kind } from './kinds';",
      'kinds.ts': 'export enum Kind { A }\nexport const Other = 1;',
      'extra.ts': "export { Kind } from './kinds';\nexport const Lone = 2;",
    });
    const dir = entry.slice(0, -'/index.ts'.length);

    expect(strayExports(entry, [`${dir}/kinds.ts`, `${dir}/extra.ts`])).toEqual(
      {
        Other: `${dir}/kinds`,
        Lone: `${dir}/extra`,
      },
    );
  });

  it('takes `injectX` for the hook `useX` in an angular copy', () => {
    const upstream = entryOf('inject-upstream', {
      'index.ts': 'export function useThing() {}',
    });
    const copy = entryOf('inject-copy', {
      'index.ts': 'export function injectThing() {}',
    });

    expect(missingExports(upstream, copy, 'angular')).toEqual([]);
    expect(missingExports(upstream, copy, 'vue-sfc')).toEqual(['useThing']);
  });

  it('reads exports from an ambient declare module sibling .d.ts', () => {
    const upstream = entryOf('ambient-upstream', {
      'index.js': 'export const open = () => 1; export default { open };',
      'index.d.ts': [
        'declare module "example-picker" {',
        '  type Preset = "low" | "high";',
        '  export interface Options { preset?: Preset }',
        '  export function open(): number;',
        '  const Picker: { open(): number };',
        '  export default Picker;',
        '}',
      ].join('\n'),
    }).replace(/index\.ts$/, 'index.js');
    const partial = entryOf('ambient-partial', {
      'index.ts': 'export const open = () => 1; export default { open };',
    });
    const complete = entryOf('ambient-complete', {
      'index.ts': [
        'export interface Options { preset?: "low" | "high" }',
        'export const open = () => 1;',
        'export default { open };',
      ].join('\n'),
    });

    expect(missingExports(upstream, partial, 'solid')).toEqual(['Options']);
    expect(missingExports(upstream, complete, 'solid')).toEqual([]);
  });
});
