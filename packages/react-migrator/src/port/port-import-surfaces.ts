// Keep adapter resolution apart from the upstream source walk
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import {
  babelTypes as t,
  reachableFiles,
  resolveModule,
} from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { TYPE_ONLY, relativeSpecifier } from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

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
  const entries = Object.values(siblings).map(ours => {
    const folder = ours.replace(OUR_SCOPE, '');
    const from = join(import.meta.dirname, '../../..', folder, 'package.json');
    const { values, types } = exportedNames(
      createRequire(from).resolve(ours),
      readFile,
    );
    return [ours, new Set([...values, ...types])];
  });
  return Object.fromEntries(entries);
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
