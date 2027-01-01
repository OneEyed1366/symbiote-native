// Puts a port on disk: its files, the helpers they import and the ledger of what was ported
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { ENGINE } from '../oracle/runtime-mock.ts';
import { filesUnder } from '../source-graph.ts';
import { runtimeFileOf } from './runtime-files.ts';
import { alignHookInterfaceReturns } from './hook-interface-types.ts';
import { bundleExternalJson } from './external-json.ts';
import { reconcilePublicClassFields } from './public-class-fields.ts';
import {
  plainFile,
  publicDeclarations,
  typeNamedObjects,
} from './public-declarations.ts';
import type { IPortTarget } from './targets.ts';
import type { IPortRuntime } from './vue-sfc/hooks.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

export { plainFile, publicDeclarations };

const LEDGER_FILE = 'ledger.json';
const DECLARATION_FILE = '.d.ts';
const AMBIENT_DECLARATION = /^\s*declare\s+(?:module\s+['"]|global\s*\{)/m;
const STATIC_ASSET = /\.(?:png|jpe?g|gif|webp|bmp|ico|avif|ttf|otf|woff2?)$/i;
const RUNTIME_EXTENSIONS = ['.ts', '.tsx', '.svelte'] as const;
const SHARED_RUNTIME_DIR = './shared-runtime/';
const ENGINE_PORT_RUNTIME_DIR = '../../../../core/engine/src/port-runtime/';
const ENGINE_HELPER_BY_SYMBOL: Readonly<Record<string, string>> = {
  keyPrefix: 'child-key',
  mappedChildKey: 'child-key',
  childKeyPath: 'child-key',
  CHILD_ITEMS: 'children',
  ChildToken: 'children',
  isToken: 'children',
  isValidElement: 'children',
  cloneElement: 'children',
  indexDrawnChildren: 'children',
  Children: 'children',
  createId: 'create-id',
  createSetter: 'create-setter',
  drawerStyles: 'drawer-state',
  drawerCommands: 'drawer-state',
  drawerHostBag: 'drawer-state',
  mountHandleReader: 'handle-member',
  narrowRef: 'narrow-ref',
  isScrollHost: 'ported-component',
  IDrawn: 'ported-component',
  IDrawing: 'ported-component',
  readElementKey: 'ported-component',
  drawData: 'ported-component',
  isDrawnElement: 'ported-component',
  copyStatics: 'ported-component',
  PortedComponent: 'ported-component',
  renderPorted: 'ported-component',
  IViewBase: 'view-props',
};

function rewriteEngineSiblingImports(code: string): string {
  const portRuntime = `${ENGINE}/port-runtime`;
  const clausePattern = new RegExp(
    `(import|export)(\\s+type)?\\s*\\{([^}]+)\\}\\s*from\\s*['"]${portRuntime}['"];?`,
    'g',
  );
  return code.replace(clausePattern, (_full, keyword: string, typeMod: string | undefined, inner: string) => {
    const byHelper = new Map<string, string[]>();
    for (const raw of inner.split(',')) {
      const item = raw.trim();
      if (!item) continue;
      const symbolName = item
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)[0]
        .trim();
      const target = ENGINE_HELPER_BY_SYMBOL[symbolName];
      if (!target) {
        throw new Error(`Unknown engine port-runtime symbol: ${symbolName}`);
      }
      const list = byHelper.get(target) ?? [];
      list.push(item);
      byHelper.set(target, list);
    }
    return [...byHelper.entries()]
      .map(
        ([target, items]) =>
          `${keyword}${typeMod ?? ''} { ${items.join(', ')} } from './${target}';`,
      )
      .join('\n');
  });
}

function rewriteRuntimeBarrel(
  sourcePath: string,
  code: string,
  runtimeDir: string,
  adapterModule: string,
): string {
  const engineDir = fileURLToPath(
    new URL(ENGINE_PORT_RUNTIME_DIR, import.meta.url),
  );
  if (sourcePath.startsWith(engineDir)) {
    return code.replaceAll("from '../index'", `from '${ENGINE}'`);
  }
  const resolvedRuntimeDir = fileURLToPath(
    new URL(runtimeDir, import.meta.url),
  );
  if (sourcePath.startsWith(resolvedRuntimeDir)) {
    return rewriteEngineSiblingImports(
      code.replaceAll("from '../index'", `from '${adapterModule}'`),
    );
  }
  return code;
}

// Where a target's copied helpers come from
export type IRuntimeSetup = {
  runtimeDir: string;
  // The files a copied helper imports, copied beside it
  companions?: Partial<Record<IPortRuntime, readonly string[]>>;
};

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

// A copied helper keeps its own extension: Solid's needs JSX where Vue's is plain TypeScript.
// One that targets spell alike sits in the shared folder
function runtimeSource(
  runtimeDir: string,
  name: string,
): { path: string; file: string } {
  for (const dir of [runtimeDir, SHARED_RUNTIME_DIR, ENGINE_PORT_RUNTIME_DIR]) {
    const sourceDir = fileURLToPath(new URL(dir, import.meta.url));
    const extension = RUNTIME_EXTENSIONS.find(each =>
      existsSync(join(sourceDir, `${name}${each}`)),
    );
    if (extension === undefined) continue;
    return {
      path: join(sourceDir, `${name}${extension}`),
      file: `${name}${extension}`,
    };
  }
  throw new Error(`no copied helper ${name} in ${runtimeDir}`);
}

function helperFiles(
  ported: IPortedFile[],
  setup: IRuntimeSetup,
  target: IPortTarget,
): Set<string> {
  const names = ported.flatMap(file => [...file.runtime]);
  return new Set(
    names.flatMap(name => [
      runtimeFileOf(name, target),
      ...(setup.companions?.[name] ?? []),
    ]),
  );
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
  setup: IRuntimeSetup,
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
  for (const helper of helperFiles(ported, setup, state.target)) {
    const { path, file } = runtimeSource(setup.runtimeDir, helper);
    const code = readFileSync(path, 'utf8');
    writeOut(
      outDir,
      file,
      rewriteRuntimeBarrel(path, code, setup.runtimeDir, state.adapterModule),
    );
    written.push(file);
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
