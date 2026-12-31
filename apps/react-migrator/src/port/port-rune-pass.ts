import { babelTypes as t, resolveModule } from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import type { IPackageState } from './vue-sfc/package-state.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';

function staleRuneImporters(
  files: string[],
  runesBefore: ReadonlyMap<string, ReadonlySet<string>>,
  runeModules: ReadonlySet<string>,
  readFile: IReadFile,
): string[] {
  if (runeModules.size === 0) return [];
  return files.filter(file => {
    const seen = runesBefore.get(file);
    if (!seen) return false;
    return readFile(file).program.body.some(stmt => {
      const source =
        t.isImportDeclaration(stmt) || t.isExportNamedDeclaration(stmt)
          ? stmt.source?.value
          : undefined;
      if (!source) return false;
      const target = resolveModule(file, source);
      return target !== null && runeModules.has(target) && !seen.has(target);
    });
  });
}

// Re-ports files whose `import type` cycle ran before a dependency joined `runeModules`
export function portAllFiles(options: {
  allFiles: string[];
  entryOut: string;
  state: IPackageState;
  readFile: IReadFile;
  portOne: (file: string) => { files: IPortedFile[]; entryOut: string | null };
}): { ported: IPortedFile[]; entryOut: string } {
  const { allFiles, state, readFile, portOne } = options;
  const portedByFile = new Map<string, IPortedFile[]>();
  const runesBefore = new Map<string, Set<string>>();
  let currentEntry = options.entryOut;
  const run = (file: string) => {
    const one = portOne(file);
    portedByFile.set(file, one.files);
    if (one.entryOut !== null) currentEntry = one.entryOut;
  };
  for (const file of allFiles) {
    runesBefore.set(file, new Set(state.runeModules));
    run(file);
  }
  for (const file of staleRuneImporters(
    allFiles,
    runesBefore,
    state.runeModules,
    readFile,
  )) {
    run(file);
  }
  return {
    ported: allFiles.flatMap(file => portedByFile.get(file) ?? []),
    entryOut: currentEntry,
  };
}
