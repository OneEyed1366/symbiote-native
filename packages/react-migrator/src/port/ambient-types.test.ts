// A `declare module` file is imported by nothing, and a port type-checks only with it beside it
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const DECLARATION = [
  "declare module 'untyped-thing/deep' {",
  '  export function read(): string;',
  '}',
].join('\n');

const FILES = {
  'index.ts': 'export const one = 1;',
  'ts-declarations/thing.d.ts': DECLARATION,
  'global.d.ts': 'type ILeftBehind = string;',
};

describe('the ambient declarations of a package', () => {
  it.each(Object.values(PORT_TARGET))(
    'go into the %s port where they were, as they were',
    target => {
      const { outDir } = portSource(`ambient-${target}`, FILES, target);

      const copy = join(outDir, 'ts-declarations/thing.d.ts');
      expect(readFileSync(copy, 'utf8')).toBe(DECLARATION);
    },
  );

  it('leave behind a `.d.ts` that declares no module', () => {
    const { outDir } = portSource('ambient-plain', FILES);

    expect(existsSync(join(outDir, 'global.d.ts'))).toBe(false);
  });
});
