// Reads a package's source the way Metro would: `.native` first, then the plain file, then an index
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
} from 'node:fs';
import { mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse } from '@babel/parser';
import type { ParserPlugin } from '@babel/parser';
import type { File, ImportDeclaration, Node, Statement } from '@babel/types';
import { babelTypes, traverse } from './babel-runtime.ts';
import { convertFlowToTs } from './flow-to-ts.ts';

export { babelTypes, traverse };

const MODULE_SUFFIXES = [
  '.android.ts',
  '.android.tsx',
  '.android.js',
  '.native.ts',
  '.native.tsx',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  // A module split by platform may have no plain file at all
  '.ios.ts',
  '.ios.tsx',
  '.ios.js',
] as const;
export const ENTRY_NAMES = [
  'index.native.ts',
  'index.native.tsx',
  'index.ts',
  'index.tsx',
  'index.js',
] as const;

export type IReadFile = (file: string) => File;

const TS_DECORATORS: ParserPlugin = [
  'decorators',
  { decoratorsBeforeExport: false },
];

function parserPlugins(file: string): ParserPlugin[] {
  if (file.endsWith('.tsx')) return ['typescript', 'jsx'];
  if (file.endsWith('.d.ts'))
    return [['typescript', { dts: true }], TS_DECORATORS];
  return file.endsWith('.ts') ? ['typescript', TS_DECORATORS] : ['flow', 'jsx'];
}

// A port mutates the AST, so parsing always returns a fresh one
export function parseSource(
  source: string,
  file: string,
  isUntypedImport?: (specifier: string) => boolean,
): File {
  const ast = parse(source, {
    sourceType: 'module',
    plugins: parserPlugins(file),
  });
  if (!file.endsWith('.ts') && !file.endsWith('.tsx'))
    convertFlowToTs(ast, isUntypedImport);
  return ast;
}

export function parseFile(file: string): File {
  const isUntypedImport = (specifier: string): boolean => {
    const resolved = resolveModule(file, specifier);
    if (
      !resolved?.endsWith('.js') ||
      existsSync(resolved.replace(/\.js$/, '.d.ts'))
    )
      return false;
    const source = readFileSync(resolved, 'utf8');
    return !/@flow\b|@(param|returns?|type|template|typedef)\b/.test(source);
  };
  return parseSource(readFileSync(file, 'utf8'), file, isUntypedImport);
}

export function createFileReader(): IReadFile {
  const files = new Map<string, File>();
  return file => {
    const cached = files.get(file);
    if (cached) return cached;
    const ast = parseFile(file);
    files.set(file, ast);
    return ast;
  };
}

const ANDROID_FILE = /\.android(?=\.[jt]sx?$)/;
const IOS_FILE = /\.ios\.[jt]sx?$/;
const SOURCE_FILE = /\.[jt]sx?$/;
const SCRIPT_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx'] as const;
type IMobilePlatform = 'android' | 'ios';
// The part of a file name that makes Metro choose it
export const PLATFORM_PART = /\.(?:native|android|ios)(?=\.[jt]sx?$)/;

// The `.ios` and `.android` files of a module that one plain name cannot stand for
export function platformFilesOf(file: string): string[] {
  const stem = file.replace(PLATFORM_PART, '').replace(SOURCE_FILE, '');
  const found = (platform: 'ios' | 'android'): string[] =>
    SCRIPT_EXTENSIONS.map(
      extension => `${stem}.${platform}${extension}`,
    ).filter(existsSync);
  const ios = found('ios');
  const android = found('android');
  // An `.android` file alone is the whole package only where no neighbour is written for iOS
  const hasIosNeighbour = (): boolean =>
    readdirSync(dirname(file)).some(name => IOS_FILE.test(name));
  const isSplit = ios.length > 0 || (android.length > 0 && hasIosNeighbour());
  return isSplit ? [...ios, ...android] : [];
}

// One plain name holds one platform, so `.android` takes it only in a module that is not split
const isOnlyPlatformFile = (file: string): boolean =>
  !ANDROID_FILE.test(file) || platformFilesOf(file).length === 0;

export function resolveModule(
  fromFile: string,
  specifier: string,
  platform?: IMobilePlatform,
): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = join(dirname(fromFile), specifier);
  if (platform !== undefined) {
    const candidates = [base, join(base, 'index')].flatMap(stem =>
      [`.${platform}`, '.native', ''].flatMap(suffix =>
        SCRIPT_EXTENSIONS.map(extension => `${stem}${suffix}${extension}`),
      ),
    );
    return (
      candidates.find(path => existsSync(path) && statSync(path).isFile()) ??
      null
    );
  }
  const candidates = [
    ...MODULE_SUFFIXES.map(suffix => base + suffix),
    ...ENTRY_NAMES.map(name => join(base, name)),
  ].filter(isOnlyPlatformFile);
  // An Android file still reaches a split module's Android half where nothing else answers
  if (ANDROID_FILE.test(fromFile))
    candidates.push(
      ...SCRIPT_EXTENSIONS.map(extension => `${base}.android${extension}`),
    );
  return (
    candidates.find(path => existsSync(path) && statSync(path).isFile()) ?? null
  );
}

export const DEFAULT_EXPORT = 'default';
export const NAMESPACE_IMPORT = '*';

// The name the source module exports for one import specifier: a name, `default` or `*`
export function importedNameOf(
  specifier: ImportDeclaration['specifiers'][number] | undefined,
) {
  if (babelTypes.isImportSpecifier(specifier)) {
    const { imported } = specifier;
    return babelTypes.isIdentifier(imported) ? imported.name : imported.value;
  }
  return babelTypes.isImportNamespaceSpecifier(specifier)
    ? NAMESPACE_IMPORT
    : DEFAULT_EXPORT;
}

export function findImportTarget(
  body: readonly Statement[],
  name: string,
): { module: string; imported: string } | null {
  for (const statement of body) {
    if (!babelTypes.isImportDeclaration(statement)) continue;
    const specifier = statement.specifiers.find(
      each => each.local.name === name,
    );
    if (specifier === undefined) continue;
    return {
      module: statement.source.value,
      imported: importedNameOf(specifier),
    };
  }
  return null;
}

// Every file reached from `roots`, each after the files it leads to
export function dependenciesFirst(
  roots: string[],
  nextOf: (file: string) => string[],
): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const next of nextOf(file)) visit(next);
    order.push(file);
  };
  for (const root of roots) visit(root);
  return order;
}

// Metro follows `require` inside callbacks, but only `export *` contributes to a barrel
export function reachableFiles(
  entry: string,
  readFile: IReadFile,
  {
    barrelsOnly = false,
    platform,
  }: {
    barrelsOnly?: boolean;
    platform?: IMobilePlatform;
  } = {},
): string[] {
  return dependenciesFirst([entry], file => {
    const ast = readFile(file);
    const targets = ast.program.body.map(statement => {
      if (babelTypes.isExportAllDeclaration(statement))
        return resolveModule(file, statement.source.value, platform);
      if (barrelsOnly) return null;
      if (
        babelTypes.isImportDeclaration(statement) ||
        babelTypes.isExportNamedDeclaration(statement)
      ) {
        return statement.source
          ? resolveModule(file, statement.source.value, platform)
          : null;
      }
      return null;
    });
    if (!barrelsOnly) {
      if (platform === undefined)
        targets.unshift(plainTwinOf(file), ...platformFilesOf(file));
      traverse(ast, {
        CallExpression({ node, scope }) {
          if (
            !babelTypes.isIdentifier(node.callee, { name: 'require' }) ||
            scope.getBinding('require')
          )
            return;
          const [source] = node.arguments;
          if (
            babelTypes.isStringLiteral(source) &&
            source.value.startsWith('.')
          ) {
            targets.push(resolveModule(file, source.value, platform));
          }
        },
      });
    }
    return targets.filter(each => each !== null);
  });
}

// Whether `root` or a node under it is one `matches` accepts
export function someNode(
  root: Node,
  matches: (node: Node) => boolean,
): boolean {
  let isFound = false;
  babelTypes.traverseFast(root, node => {
    if (matches(node)) isFound = true;
  });
  return isFound;
}

// The fields of a `package.json` that name the built entry
type IPackageManifest = { main?: unknown; types?: unknown };
const MANIFEST_ENTRY_FIELDS = [
  'main',
  'types',
] as const satisfies readonly (keyof IPackageManifest)[];
const BUILT_EXTENSION = /(\.d\.ts|\.[jt]sx?)$/;
const TOP_FOLDER = /^(\.\/)?[^/]+\//;

export function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name));
}

export const PLATFORM_SUFFIX = /\.(?:native|android)(?=\.[jt]sx?$)/;

const NATIVE_SCRIPT = /\.native(?=\.ts$)/;
const REACT_IMPORT = /from\s+['"]react['"]/;

// A plain file kept beside its `.native` one gives tsc the types upstream builds with.
// React code stays unpaired: two files could emit one `Name.vue`, or a rune Metro cannot compile
export function plainTwinOf(file: string): string | null {
  const twin = file.replace(NATIVE_SCRIPT, '');
  if (twin === file || !existsSync(twin)) return null;
  const hasReactImport = [file, twin].some(each =>
    REACT_IMPORT.test(readFileSync(each, 'utf8')),
  );
  return hasReactImport ? null : twin;
}

// In a copy of a package, `X.native` takes the place of `X`, as a phone's bundle has it
export function takeNativeFiles(dir: string): void {
  const taken = filesUnder(dir).filter(
    each => PLATFORM_SUFFIX.test(each) && isOnlyPlatformFile(each),
  );
  for (const file of taken) {
    renameSync(file, file.replace(PLATFORM_SUFFIX, ''));
  }
}

export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (cause) {
    throw new Error(`cannot read ${path}`, { cause });
  }
}

type IDependencySection =
  'dependencies' | 'devDependencies' | 'peerDependencies';

function dependenciesOf(
  packageDir: string,
  section: IDependencySection,
): string[] {
  const manifest = readJson(join(packageDir, 'package.json'));
  if (typeof manifest !== 'object' || manifest === null) return [];
  const listed: unknown = Reflect.get(manifest, section);
  if (typeof listed !== 'object' || listed === null) return [];
  return Object.keys(listed);
}

const BARE_IMPORT =
  /(?:from|import|require\()\s*['"](@[\w.-]+\/[\w.-]+|\w[\w.-]*)['"/]/g;

// What upstream's own files import from `names`, though no section of its manifest lists them
function importedFrom(upstreamDir: string, names: readonly string[]): string[] {
  const used = new Set(
    filesUnder(upstreamDir)
      .filter(file => BUILT_EXTENSION.test(file))
      .flatMap(file =>
        [...readFileSync(file, 'utf8').matchAll(BARE_IMPORT)].map(
          hit => hit[1],
        ),
      ),
  );
  return names.filter(name => used.has(name));
}

// Linked above a port, so tsc and vitest resolve its package's dependencies, nothing installed.
// `upstream` stays out: a port still importing it would run upstream and pass for the copy
export function linkDependencies(
  packageDir: string,
  portsDir: string,
  upstream: string,
  imported: readonly string[] = [],
): void {
  const installed = join(packageDir, 'node_modules');
  rmSync(join(portsDir, 'node_modules', upstream), {
    recursive: true,
    force: true,
  });
  // Upstream's own declarations type-check only beside the types upstream builds with
  const types = dependenciesOf(
    join(installed, upstream),
    'devDependencies',
  ).filter(name => name.startsWith('@types/'));
  // A peer of upstream that the package installs as a `devDependency`, as an app would
  const upstreamPeers = dependenciesOf(
    join(installed, upstream),
    'peerDependencies',
  );
  const peers = dependenciesOf(packageDir, 'devDependencies').filter(name =>
    upstreamPeers.includes(name),
  );
  const wanted = [
    ...dependenciesOf(packageDir, 'dependencies'),
    ...types,
    ...peers,
    ...importedFrom(
      join(installed, upstream),
      dependenciesOf(packageDir, 'devDependencies'),
    ),
    ...imported,
  ].filter(name => name !== upstream && existsSync(join(installed, name)));
  // Upstream's own dependencies sit beside its real folder, not in the package
  const root = realpathSync(join(installed, upstream)).slice(
    0,
    -upstream.length,
  );
  const own = dependenciesOf(join(installed, upstream), 'dependencies')
    .map((name): [string, string] => [name, join(root, name)])
    .filter(([name, source]) => name !== upstream && existsSync(source));
  const sources = new Map([
    ...own,
    ...wanted.map((name): [string, string] => [name, join(installed, name)]),
  ]);
  for (const [name, source] of sources) {
    const link = join(portsDir, 'node_modules', name);
    mkdirSync(dirname(link), { recursive: true });
    rmSync(link, { recursive: true, force: true });
    symlinkSync(source, link, 'dir');
  }
}

// `build/Thing.js` of the manifest above the sources stands for `Thing.ts` among them
function manifestEntry(root: string): string | undefined {
  const manifestPath = join(dirname(root), 'package.json');
  if (!existsSync(manifestPath)) return undefined;
  const manifest = readJson(manifestPath);
  if (typeof manifest !== 'object' || manifest === null) return undefined;
  for (const field of MANIFEST_ENTRY_FIELDS) {
    const built: unknown = Reflect.get(manifest, field);
    if (typeof built !== 'string' || !TOP_FOLDER.test(built)) continue;
    const inSources = `./${built.replace(TOP_FOLDER, '').replace(BUILT_EXTENSION, '')}`;
    const source = resolveModule(join(root, 'index'), inSources);
    if (source !== null) return source;
  }
  return undefined;
}

export function findEntry(root: string): string | undefined {
  const index = ENTRY_NAMES.map(name => join(root, name)).find(path =>
    existsSync(path),
  );
  return index ?? manifestEntry(root);
}
