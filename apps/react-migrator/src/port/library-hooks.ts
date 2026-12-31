// `expo-modules-core` writes some API as React hooks: a port takes each from its source
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, sep } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import type { Statement } from '@babel/types';
import {
  babelTypes as t,
  dependenciesFirst,
  resolveModule,
} from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { REACT_MODULE } from './react-shapes.ts';
import { declaredName } from './vue-sfc/statements.ts';
import { TYPE_ONLY } from './vue-sfc/sfc-imports.ts';
import type { ILibrary } from './vue-sfc/sfc-imports.ts';

export const HOST_LIBRARY = 'expo-modules-core';
// `expo` re-exports the library, and a port depends on the library only
export const LIBRARY_SPECIFIERS: ReadonlySet<string> = new Set([
  'expo',
  HOST_LIBRARY,
]);

// Only `expo` has this hook, so the port takes its source from the migrator
const EVENT_HOOK = 'useEvent';
const EVENT_HOOK_FILE = fileURLToPath(
  new URL('./stand-ins/useEvent.ts', import.meta.url),
);

// A `.tsx` file of the library renders a view, which no hook rule can port
// A hook file takes a value from React, or from a hook file that does: a hook may only pass on
function hookFilesAmong(files: string[], readFile: IReadFile): Set<string> {
  const verdicts = new Map<string, boolean>();
  const takesHook = (file: string, statement: Statement): boolean => {
    if (!t.isImportDeclaration(statement) || statement.importKind === TYPE_ONLY)
      return false;
    if (statement.source.value === REACT_MODULE) return true;
    const target = resolveModule(file, statement.source.value);
    return target !== null && isHookFile(target);
  };
  const isHookFile = (file: string): boolean => {
    const known = verdicts.get(file);
    if (known !== undefined) return known;
    // A cycle between two files answers `false` for the one still being read
    verdicts.set(file, false);
    const isHook =
      file.endsWith('.ts') &&
      readFile(file).program.body.some(statement => takesHook(file, statement));
    verdicts.set(file, isHook);
    return isHook;
  };
  return new Set(files.filter(isHookFile));
}

// One export statement of `file`: the names it adds, each with the file that has it
function exportedBy(file: string, statement: Statement): [string, string][] {
  if (!t.isExportNamedDeclaration(statement)) return [];
  const { declaration, source, specifiers } = statement;
  if (declaration) {
    const names = declaredName(statement).split(',').filter(Boolean);
    return names.map(name => [name, file]);
  }
  const home = source ? (resolveModule(file, source.value) ?? file) : file;
  return specifiers.flatMap(({ exported }) =>
    t.isIdentifier(exported) ? [[exported.name, home]] : [],
  );
}

function librarySurface(
  index: string,
  readFile: IReadFile,
): Map<string, string> {
  const found = new Map<string, string>();
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const statement of readFile(file).program.body) {
      for (const [name, home] of exportedBy(file, statement))
        found.set(name, home);
      if (!t.isExportAllDeclaration(statement)) continue;
      const target = resolveModule(file, statement.source.value);
      if (target !== null) visit(target);
    }
  };
  visit(index);
  return found;
}

// The library as installed where the package's own imports of it resolve, `null` when it is not
export function readLibrary(
  root: string,
  readFile: IReadFile,
): ILibrary | null {
  const searched =
    createRequire(join(root, 'index.ts')).resolve.paths(HOST_LIBRARY) ?? [];
  const dirs = searched.map(modules => join(modules, HOST_LIBRARY, 'src'));
  const dir = dirs.find(each => existsSync(join(each, 'index.ts')));
  if (dir === undefined) return null;
  const declaredIn = librarySurface(join(dir, 'index.ts'), readFile);
  if (!declaredIn.has(EVENT_HOOK)) declaredIn.set(EVENT_HOOK, EVENT_HOOK_FILE);
  const files = [...new Set(declaredIn.values())];
  return {
    dir,
    declaredIn,
    hookFiles: hookFilesAmong(files, readFile),
  };
}

// A library file's declarations are exported at `/types`; the root has a value under the same name
export function libraryHomeOf(file: string): string {
  return basename(dirname(file)) === 'ts-declarations'
    ? `${HOST_LIBRARY}/types`
    : HOST_LIBRARY;
}

// Where a file of the library lands in a port, `null` for a file of the package
export function libraryOutPath(library: ILibrary, file: string): string | null {
  if (file === EVENT_HOOK_FILE)
    return join(HOST_LIBRARY, 'hooks', basename(file));
  return file.startsWith(library.dir + sep)
    ? join(HOST_LIBRARY, relative(library.dir, file))
    : null;
}

// The hook file a value of this name comes from, when the library has one
export function hookFileOf(library: ILibrary, name: string): string | null {
  const home = library.declaredIn.get(name);
  return home !== undefined && library.hookFiles.has(home) ? home : null;
}

// The names one statement takes from the library as values
function takenValues(statement: Statement): string[] {
  const isLink =
    t.isImportDeclaration(statement) || t.isExportNamedDeclaration(statement);
  if (!isLink || !LIBRARY_SPECIFIERS.has(statement.source?.value ?? ''))
    return [];
  return (statement.specifiers ?? []).flatMap(specifier => {
    if (t.isImportSpecifier(specifier)) {
      return specifier.importKind !== TYPE_ONLY &&
        t.isIdentifier(specifier.imported)
        ? [specifier.imported.name]
        : [];
    }
    return t.isExportSpecifier(specifier) ? [specifier.local.name] : [];
  });
}

// Only `expo` has this one, and an app of ours does not depend on `expo`: the port asks `ExpoGo`
export const EXPO_GO_NAME = 'isRunningInExpoGo';
const EXPO_GO_FILE = 'ExpoGo.ts';
const EXPO_GO_SOURCE = [
  `import { requireNativeModule } from '${HOST_LIBRARY}';`,
  '',
  `export function ${EXPO_GO_NAME}(): boolean {`,
  '  try {',
  "    return requireNativeModule('ExpoGo') != null;",
  '  } catch {',
  '    return false;',
  '  }',
  '}',
  '',
].join('\n');

export const isExpoGoName = (library: ILibrary, name: string): boolean =>
  name === EXPO_GO_NAME && !library.declaredIn.has(name);

// Where the port keeps that function, a path inside the library's folder like its other files
export const expoGoPath = (library: ILibrary): string =>
  join(library.dir, EXPO_GO_FILE);

// The file a port gets when its own files take that name, `null` when none does
export function expoGoOutput(
  own: string[],
  readFile: IReadFile,
  library: ILibrary,
): { outPath: string; code: string } | null {
  const names = own.flatMap(file =>
    readFile(file).program.body.flatMap(takenValues),
  );
  if (!names.some(name => isExpoGoName(library, name))) return null;
  return {
    outPath: libraryOutPath(library, expoGoPath(library)) ?? EXPO_GO_FILE,
    code: EXPO_GO_SOURCE,
  };
}

// The hook files a package takes a value from, each after those it imports itself
export function borrowedFiles(
  own: string[],
  readFile: IReadFile,
  library: ILibrary,
): string[] {
  const statements = own.flatMap(file => readFile(file).program.body);
  const roots = statements
    .flatMap(takenValues)
    .flatMap(name => hookFileOf(library, name) ?? []);
  return dependenciesFirst(roots, file =>
    readFile(file).program.body.flatMap(statement => {
      if (!t.isImportDeclaration(statement)) return [];
      const target = resolveModule(file, statement.source.value);
      return target !== null && library.hookFiles.has(target) ? [target] : [];
    }),
  );
}
