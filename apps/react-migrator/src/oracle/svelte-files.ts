// `.svelte` files as the TSX `svelte2tsx` writes of them, which tsc resolves in their place
import { relative } from 'node:path';
import { createRequire } from 'node:module';
import { svelte2tsx } from 'svelte2tsx';
import ts from 'typescript';
import { filesUnder } from '../source-graph.ts';

export const SVELTE_COMPONENT =
  "import('svelte').Component<Record<string, unknown>>";
const SVELTE_FILE = /\.svelte$/;
// The language of the markup the TSX is written in, as the Svelte language tools declare it
const MARKUP_TYPINGS = [
  'svelte2tsx/svelte-shims-v4.d.ts',
  'svelte2tsx/svelte-jsx-v4.d.ts',
] as const;

export type IVirtualFiles = {
  host: ts.CompilerHost;
  files: string[];
  errors: string[];
};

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
  const virtual = new Map(
    filesUnder(outDir)
      .filter(file => SVELTE_FILE.test(file))
      .map(file => [`${file}.tsx`, file]),
  );
  const host = ts.createCompilerHost(options);
  const { readFile, fileExists } = host;
  host.fileExists = path => virtual.has(path) || fileExists(path);
  const errors: string[] = [];
  // Parse on demand so unreachable components cannot break an entry check
  host.readFile = path => {
    const filename = virtual.get(path);
    if (!filename) return readFile(path);
    const source = readFile(filename);
    if (source === undefined) return undefined;
    try {
      return svelte2tsx(source, { filename, isTsFile: true, mode: 'ts' }).code;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'CompileError')
        throw error;
      const message = error.message.replaceAll('\n', ' ');
      errors.push(`${relative(outDir, filename)}: ${message}`);
      return `declare const component: ${SVELTE_COMPONENT}; export default component;`;
    }
  };
  const require_ = createRequire(import.meta.url);
  const typings =
    virtual.size === 0
      ? []
      : MARKUP_TYPINGS.map(name => require_.resolve(name));
  return { host, files: [...virtual.keys(), ...typings], errors };
}
