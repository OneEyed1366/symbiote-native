// A mini package written to disk and ported, for a test of one general rule
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT_TARGET, portPackage } from './port-package.ts';
import type { IPortReport, IPortTarget } from './port-package.ts';

const SCRATCH = fileURLToPath(new URL('../../.ports/rules', import.meta.url));

export type IPortedCase = { entries: IPortReport['entries']; outDir: string };

export function portSource(
  name: string,
  files: Record<string, string>,
  target: IPortTarget = PORT_TARGET.vueSfc,
): IPortedCase {
  const inDir = join(SCRATCH, name, 'in');
  const outDir = join(SCRATCH, name, 'out');
  rmSync(inDir, { recursive: true, force: true });
  for (const [path, code] of Object.entries(files)) {
    mkdirSync(dirname(join(inDir, path)), { recursive: true });
    writeFileSync(join(inDir, path), code);
  }
  const report = portPackage(inDir, outDir, target);
  return { entries: report.entries, outDir };
}

export function statusOf(ported: IPortedCase, name: string): string | undefined {
  const entry = ported.entries.find(each => each.name === name);
  return entry?.reason ?? entry?.status;
}
