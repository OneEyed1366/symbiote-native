// Puts a port on disk: its files and the ledger of what was ported
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { filesUnder } from '../source-graph.ts';
import { alignHookInterfaceReturns } from './hook-interface-types.ts';
import { bundleExternalJson } from './external-json.ts';
import { reconcilePublicClassFields } from './public-class-fields.ts';
import {
  plainFile,
  publicDeclarations,
  typeNamedObjects,
} from './public-declarations.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

export { plainFile, publicDeclarations };

const LEDGER_FILE = 'ledger.json';
const DECLARATION_FILE = '.d.ts';
const AMBIENT_DECLARATION = /^\s*declare\s+(?:module\s+['"]|global\s*\{)/m;
const STATIC_ASSET = /\.(?:png|jpe?g|gif|webp|bmp|ico|avif|ttf|otf|woff2?)$/i;

// A line that reaches another file, which a verbatim copy would leave pointing at upstream's
const REACHES_OUT =
  /^\s*import\b|^\s*export\s*(?:\*|\{[^}]*\})[^;'"]*\bfrom\b|\brequire\(/m;

// Self-contained JavaScript with its types, a generated parser mostly: both are carried
export function typedScript(
  file: string,
  outPath: string,
): [string, string][] | null {
  const declaration = file.replace(/\.js$/, DECLARATION_FILE);
  if (declaration === file || !existsSync(declaration)) return null;
  const code = readFileSync(file, 'utf8');
  const types = readFileSync(declaration, 'utf8');
  if (REACHES_OUT.test(code) || REACHES_OUT.test(types)) return null;
  const stem = outPath.replace(/\.[jt]sx?$/, '');
  return [
    [`${stem}.js`, code],
    [`${stem}${DECLARATION_FILE}`, types],
  ];
}

// A previous port is replaced whole; a folder that holds anything else is left alone
export function clearOutDir(outDir: string): void {
  if (!existsSync(outDir)) return;
  const isPreviousPort = existsSync(join(outDir, LEDGER_FILE));
  if (!isPreviousPort && readdirSync(outDir).length > 0) {
    throw new Error(
      `${outDir} is not empty and holds no ${LEDGER_FILE}: refusing to overwrite it`,
    );
  }
  rmSync(outDir, { recursive: true, force: true });
}

export function writeOut(
  outDir: string,
  path: string,
  code: string | Uint8Array,
): void {
  const target = join(outDir, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, code);
}

// No file imports ambient declaration files, so the walk from the entry never meets one
function copyAmbient(root: string, outDir: string): string[] {
  const declaring = filesUnder(root).filter(
    file =>
      file.endsWith(DECLARATION_FILE) &&
      AMBIENT_DECLARATION.test(readFileSync(file, 'utf8')),
  );
  return declaring.map(file => {
    const path = relative(root, file);
    writeOut(outDir, path, readFileSync(file, 'utf8'));
    return path;
  });
}

// Binary image/font assets are referenced by relative path but never walked as JS/TS modules
function copyAssets(root: string, outDir: string): string[] {
  return filesUnder(root)
    .filter(file => STATIC_ASSET.test(file))
    .map(file => {
      const path = relative(root, file);
      writeOut(outDir, path, readFileSync(file));
      return path;
    });
}

export function writePort(
  outDir: string,
  ported: IPortedFile[],
  state: IPackageState,
): string[] {
  alignHookInterfaceReturns(ported, state.target);
  typeNamedObjects(ported);
  reconcilePublicClassFields(ported, state.root);
  const written: string[] = [
    ...copyAmbient(state.root, outDir),
    ...copyAssets(state.root, outDir),
  ];
  written.push(
    ...bundleExternalJson(ported, state.root, (path, code) =>
      writeOut(outDir, path, code),
    ),
  );
  for (const file of ported) {
    if (file.moduleCode !== null) {
      writeOut(outDir, file.outPath, file.moduleCode);
      written.push(file.outPath);
    }
    for (const sfc of file.sfcs) {
      writeOut(outDir, sfc.outPath, sfc.code);
      written.push(sfc.outPath);
    }
  }
  const entries = ported.flatMap(file =>
    file.entries.map(entry => ({
      ...entry,
      file: relative(state.root, entry.file),
    })),
  );
  writeOut(
    outDir,
    LEDGER_FILE,
    `${JSON.stringify({ files: written, entries }, null, 2)}\n`,
  );
  return written;
}
