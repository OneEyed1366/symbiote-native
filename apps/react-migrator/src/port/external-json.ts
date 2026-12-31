// Copies relative JSON imports that escape `src/` into the port and rewrites their specifiers
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { relativeSpecifier } from './vue-sfc/sfc-imports.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';

const EXTERNAL_DIR = '__external__';
const JSON_IMPORT = /(from\s+|require\s*\(\s*)(['"])(\.\.?\/[^'"]+\.json)\2/g;

export function bundleExternalJson(
  ported: IPortedFile[],
  root: string,
  write: (outPath: string, code: string) => void,
): string[] {
  const written: string[] = [];
  const copied = new Set<string>();
  for (const file of ported) {
    if (file.moduleCode === null) continue;
    const fromDir = dirname(join(root, file.outPath));
    file.moduleCode = file.moduleCode.replace(
      JSON_IMPORT,
      (match, prefix: string, quote: string, specifier: string) => {
        const abs = resolve(fromDir, specifier);
        const rel = relative(root, abs);
        if (!rel.startsWith('..') || !existsSync(abs)) return match;
        const dest = join(
          EXTERNAL_DIR,
          rel.replace(/\.\.(?:\/|\\)/g, '__up__/'),
        );
        if (!copied.has(dest)) {
          copied.add(dest);
          write(dest, readFileSync(abs, 'utf8'));
          written.push(dest);
        }
        const next = relativeSpecifier(file.outPath, dest);
        return `${prefix}${quote}${next}${quote}`;
      },
    );
  }
  return written;
}
