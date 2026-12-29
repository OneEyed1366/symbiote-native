import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { resolveModule } from '../../source-graph.ts';

export { fcReferenceIn } from '../vue-sfc/component-props.ts';

function readManifest(path: string): {
  name?: unknown;
  source?: unknown;
  types?: unknown;
  typings?: unknown;
} | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof raw !== 'object' || raw === null) return null;
    return {
      name: Reflect.get(raw, 'name'),
      source: Reflect.get(raw, 'source'),
      types: Reflect.get(raw, 'types'),
      typings: Reflect.get(raw, 'typings'),
    };
  } catch {
    return null;
  }
}

function typesEntryFromManifest(manifestPath: string): string | null {
  if (!existsSync(manifestPath)) return null;
  const manifest = readManifest(manifestPath);
  const types = manifest?.types ?? manifest?.typings;
  if (typeof types !== 'string') return null;
  const resolved = join(dirname(manifestPath), types);
  return existsSync(resolved) ? resolved : null;
}

// Resolves a bare package import to its published `.d.ts` entry in an ancestor `node_modules`
export function resolvePackageTypesEntry(
  fromFile: string,
  specifier: string,
): string | null {
  if (specifier.startsWith('.') || specifier.startsWith('/')) return null;
  const parts = specifier.split('/');
  const pkgName = specifier.startsWith('@')
    ? parts.slice(0, 2).join('/')
    : parts[0];
  if (pkgName !== specifier) return null;
  let dir = dirname(fromFile);
  while (true) {
    const found = typesEntryFromManifest(
      join(dir, 'node_modules', pkgName, 'package.json'),
    );
    if (found !== null) return found;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// Resolves a bare self-import (`import type { P } from 'this-pkg'`) to the package's source entry
export function resolveOwnPackageEntry(
  fromFile: string,
  specifier: string,
): string | null {
  if (specifier.startsWith('.') || specifier.startsWith('/')) return null;
  let dir = dirname(fromFile);
  while (true) {
    const manifestPath = join(dir, 'package.json');
    if (existsSync(manifestPath)) {
      const manifest = readManifest(manifestPath);
      if (manifest === null || manifest.name !== specifier) return null;
      if (typeof manifest.source === 'string') {
        const entry = manifest.source.replace(/\.[cm]?[jt]sx?$/, '');
        return resolveModule(join(dir, 'index'), `./${entry}`);
      }
      return (
        resolveModule(join(dir, 'src', 'index'), './index') ??
        resolveModule(join(dir, 'index'), './index')
      );
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
