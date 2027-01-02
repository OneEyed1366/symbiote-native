// Keep adapter resolution apart from the upstream source walk
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import {
  babelTypes as t,
  reachableFiles,
  readJson,
  resolveModule,
} from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { TYPE_ONLY, relativeSpecifier } from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

// A package importing its own public types must see the port's event and handle types
export function ownTypeImports(
  root: string,
  entry: string,
  read: IReadFile,
): IReadFile {
  const manifest = [root, dirname(root)]
    .map(dir => join(dir, 'package.json'))
    .find(file => existsSync(file));
  if (!manifest) return read;
  const data = readJson(manifest);
  if (!data || typeof data !== 'object') return read;
  const name: unknown = Reflect.get(data, 'name');
  const source: unknown = Reflect.get(data, 'source');
  if (typeof name !== 'string' || typeof source !== 'string') return read;
  const stem = resolve(dirname(manifest), source).replace(SCRIPT_EXTENSION, '');
  if (stem !== resolve(entry).replace(SCRIPT_EXTENSION, '')) return read;
  return file => {
    const ast = read(file);
    if (file === entry) return ast;
    for (const statement of ast.program.body) {
      if (
        !t.isImportDeclaration(statement) ||
        statement.importKind !== TYPE_ONLY
      )
        continue;
      if (statement.source.value !== name) continue;
      statement.source.value = relativeSpecifier(file, entry).replace(
        SCRIPT_EXTENSION,
        '',
      );
    }
    return ast;
  };
}

// Every target uses the tag table derived from `@symbiote-native/components`
const TAG_TABLE_MODULE = '@symbiote-native/vue';
const INTRINSIC_TAGS_FILE = '../intrinsic-tags.cjs';
const OUR_SCOPE = /^@symbiote-native\//;
const ANDROID_SCRIPT = /\.android\.[jt]sx?$/;
const SCRIPT_EXTENSION = /\.[jt]sx?$/;

type IExportedNames = { values: Set<string>; types: Set<string> };

// The names a barrel exports by name, through its `export *`
function exportedNames(barrel: string, readFile: IReadFile): IExportedNames {
  const values = new Set<string>();
  const types = new Set<string>();
  const barrels = reachableFiles(barrel, readFile, { barrelsOnly: true });
  for (const statement of barrels.flatMap(
    file => readFile(file).program.body,
  )) {
    if (!t.isExportNamedDeclaration(statement)) continue;
    for (const specifier of statement.specifiers) {
      if (
        !t.isExportSpecifier(specifier) ||
        !t.isIdentifier(specifier.exported)
      )
        continue;
      const isType =
        statement.exportKind === TYPE_ONLY ||
        specifier.exportKind === TYPE_ONLY;
      (isType ? types : values).add(specifier.exported.name);
    }
  }
  return { values, types };
}

// A `react-native` import retargets to the names the adapter's barrel exports
export function adapterExports(
  adapterModule: string,
  readFile: IReadFile,
): IExportedNames {
  const barrel = createRequire(import.meta.url).resolve(adapterModule);
  return exportedNames(barrel, readFile);
}

// Our package `@symbiote-native/x` sits in `packages/x`, and resolves itself by name from there
export function siblingExports(
  siblings: Readonly<Record<string, string>>,
  readFile: IReadFile,
): IPackageState['siblingExports'] {
  const result: Record<string, ReadonlySet<string>> = {};
  for (const ours of Object.values(siblings)) {
    const folder = ours.replace(OUR_SCOPE, '');
    const from = join(import.meta.dirname, '../../..', folder, 'package.json');
    if (!existsSync(from)) continue;
    let barrel: string;
    try {
      barrel = createRequire(from).resolve(ours);
    } catch {
      continue;
    }
    const { values, types } = exportedNames(barrel, readFile);
    result[ours] = new Set([...values, ...types]);
  }
  return result;
}

// Svelte checks both platforms together, so Android-only consumers name their Android modules
export function androidImportReader(
  entry: string,
  readFile: IReadFile,
  parseForPort: IReadFile,
  outPathOf: IPackageState['outPathOf'],
): IReadFile {
  const iosFiles = new Set(
    reachableFiles(entry, readFile, { platform: 'ios' }),
  );
  const androidFiles = new Set(
    reachableFiles(entry, readFile, { platform: 'android' }),
  );
  return file => {
    const ast = parseForPort(file);
    if (!androidFiles.has(file) || iosFiles.has(file)) return ast;
    for (const statement of ast.program.body) {
      if (
        !t.isImportDeclaration(statement) &&
        !t.isExportNamedDeclaration(statement)
      )
        continue;
      const source = statement.source;
      if (!source) continue;
      const target = resolveModule(file, source.value, 'android');
      if (target === null || !ANDROID_SCRIPT.test(outPathOf(target))) continue;
      source.value = relativeSpecifier(file, target).replace(
        SCRIPT_EXTENSION,
        '',
      );
    }
    return ast;
  };
}

// The host tags the adapter's compilers take as elements, from the table they read themselves
export function intrinsicTags(): ReadonlySet<string> {
  const require_ = createRequire(import.meta.url);
  const tags: unknown = require_(
    join(dirname(require_.resolve(TAG_TABLE_MODULE)), INTRINSIC_TAGS_FILE),
  );
  if (!(tags instanceof Set))
    throw new Error(`${TAG_TABLE_MODULE} ${INTRINSIC_TAGS_FILE} is no Set`);
  return new Set([...tags].filter(tag => typeof tag === 'string'));
}
