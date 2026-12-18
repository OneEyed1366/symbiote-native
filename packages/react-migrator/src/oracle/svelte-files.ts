// `.svelte` files as the TSX `svelte2tsx` writes of them, which tsc resolves in their place
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { svelte2tsx } from 'svelte2tsx';
import ts from 'typescript';
import { filesUnder } from '../source-graph.ts';

const SVELTE_FILE = /\.svelte$/;
// The language of the markup the TSX is written in, as the Svelte language tools declare it
const MARKUP_TYPINGS = [
  'svelte2tsx/svelte-shims-v4.d.ts',
  'svelte2tsx/svelte-jsx-v4.d.ts',
] as const;

export type IVirtualFiles = { host: ts.CompilerHost; files: string[] };

const VIRTUAL_FILE = /\.svelte\.tsx$/;
// The adapter types no host tag, so `<view>` is checked as an unknown HTML element
const UNKNOWN_PROPERTY = 2_353;
const HTML_PROPS = 'HTMLProps<';

export const isReported = (diagnostic: ts.Diagnostic): boolean =>
  !VIRTUAL_FILE.test(diagnostic.file?.fileName ?? '') ||
  diagnostic.code !== UNKNOWN_PROPERTY ||
  !ts
    .flattenDiagnosticMessageText(diagnostic.messageText, ' ')
    .includes(HTML_PROPS);

export const sourceName = (path: string): string =>
  path.replace(VIRTUAL_FILE, '.svelte');

export function withSvelteFiles(
  outDir: string,
  options: ts.CompilerOptions,
): IVirtualFiles {
  const virtual = new Map<string, string>();
  for (const file of filesUnder(outDir).filter(each =>
    SVELTE_FILE.test(each),
  )) {
    const source = readFileSync(file, 'utf8');
    const { code } = svelte2tsx(source, {
      filename: file,
      isTsFile: true,
      mode: 'ts',
    });
    virtual.set(`${file}.tsx`, code);
  }
  const host = ts.createCompilerHost(options);
  const { readFile, fileExists } = host;
  host.fileExists = path => virtual.has(path) || fileExists(path);
  host.readFile = path => virtual.get(path) ?? readFile(path);
  const require_ = createRequire(import.meta.url);
  const typings =
    virtual.size === 0
      ? []
      : MARKUP_TYPINGS.map(name => require_.resolve(name));
  return { host, files: [...virtual.keys(), ...typings] };
}
