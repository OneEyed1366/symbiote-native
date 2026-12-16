// The unchanged copy of upstream runs under vitest, which knows no platform files of Metro
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { takeNativeFiles } from '../source-graph';

const DIR = fileURLToPath(
  new URL('../../.ports/rules/upstream-copy', import.meta.url),
);

function written(files: Record<string, string>): string {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(join(DIR, 'nested'), { recursive: true });
  for (const [path, code] of Object.entries(files))
    writeFileSync(join(DIR, path), code);
  return DIR;
}

const read = (path: string): string => readFileSync(join(DIR, path), 'utf8');

describe('the copy of upstream, read as Metro reads it for a phone', () => {
  it('holds the `.native` file under the plain name, in a nested folder too', () => {
    const dir = written({
      'where.ts': 'web',
      'where.native.ts': 'native',
      'nested/view.tsx': 'web view',
      'nested/view.native.tsx': 'native view',
    });

    takeNativeFiles(dir);

    expect(read('where.ts')).toBe('native');
    expect(read('nested/view.tsx')).toBe('native view');
    expect(existsSync(join(dir, 'where.native.ts'))).toBe(false);
  });

  // An Android-only package keeps its code in `X.android`, beside the web stub `X`
  it('holds a `.android` file under the plain name when no `.ios` file stands beside it', () => {
    const dir = written({ 'bar.ts': 'stub', 'bar.android.ts': 'android' });

    takeNativeFiles(dir);

    expect(read('bar.ts')).toBe('android');
    expect(existsSync(join(dir, 'bar.android.ts'))).toBe(false);
  });

  it('leaves `.android` and `.ios` files as they are, since one plain name cannot hold both', () => {
    const dir = written({
      'bar.android.ts': 'android',
      'bar.ios.ts': 'ios',
      'bar.ts': 'stub',
    });

    takeNativeFiles(dir);

    expect(read('bar.ts')).toBe('stub');
    expect(read('bar.android.ts')).toBe('android');
  });

  it('keeps a file with no `.native` twin, and gives a lone `.native` one its plain name', () => {
    const dir = written({ 'plain.ts': 'plain', 'only.native.ts': 'native' });

    takeNativeFiles(dir);

    expect(read('plain.ts')).toBe('plain');
    expect(read('only.ts')).toBe('native');
  });
});
