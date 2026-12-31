// A package with two surfaces is ported from the entry the caller names
import { existsSync } from 'node:fs';
import '../slow-compile.fixture';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portSource } from './rules-harness';

const FILES = {
  'index.ts': "export const current = 'current';",
  'legacy/index.ts': "export const old = 'old';",
};

describe('the entry a port starts from', () => {
  it('is the package entry unless the caller names another file', () => {
    const port = portSource('entry-default', FILES);

    expect(port.entryOut).toBe('index.ts');
    expect(existsSync(join(port.outDir, 'legacy/index.ts'))).toBe(false);
  });

  it('is the file the caller names, and only what it reaches is ported', () => {
    const port = portSource('entry-named', FILES, undefined, {
      entryFile: 'legacy/index.ts',
    });

    expect(port.entryOut).toBe('legacy/index.ts');
    expect(existsSync(join(port.outDir, 'index.ts'))).toBe(false);
  });
});
