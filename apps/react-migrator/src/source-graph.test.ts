// Which file an import reaches: the one Metro picks for the platform the port stands for
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveModule } from './source-graph';

const DIR = fileURLToPath(new URL('../.ports/rules/resolve', import.meta.url));

function written(names: string[]): string {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  for (const name of names) writeFileSync(join(DIR, name), '');
  return join(DIR, 'index.ts');
}

describe('the file an import resolves to', () => {
  it('is the `.android` one when it is the only platform file beside the plain one', () => {
    const from = written(['bar.ts', 'bar.android.ts']);

    expect(resolveModule(from, './bar')).toBe(join(DIR, 'bar.android.ts'));
  });

  it('is the plain one when `.ios` and `.android` files both stand beside it', () => {
    const from = written(['bar.ts', 'bar.android.ts', 'bar.ios.ts']);

    expect(resolveModule(from, './bar')).toBe(join(DIR, 'bar.ts'));
  });

  it('is the plain one where a neighbour is written for iOS, so the plain one is the iOS body', () => {
    const from = written(['bar.ts', 'bar.android.ts', 'foo.ios.ts']);

    expect(resolveModule(from, './bar')).toBe(join(DIR, 'bar.ts'));
  });

  it('is the `.native` one over the plain one, as before', () => {
    const from = written(['bar.ts', 'bar.native.ts']);

    expect(resolveModule(from, './bar')).toBe(join(DIR, 'bar.native.ts'));
  });
});
