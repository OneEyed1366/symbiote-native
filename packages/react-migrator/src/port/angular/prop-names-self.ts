import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { resolveModule } from '../../source-graph.ts';

export { fcReferenceIn } from '../vue-sfc/component-props.ts';

function readManifest(
  path: string,
): { name?: unknown; source?: unknown } | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof raw !== 'object' || raw === null) return null;
    return {
      name: Reflect.get(raw, 'name'),
      source: Reflect.get(raw, 'source'),
    };
  } catch {
    return null;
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
