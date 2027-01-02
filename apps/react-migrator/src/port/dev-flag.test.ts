// A port drops the blocks that name a context for React's devtools, and what only they read
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const named = (flag: string, ...more: string[]): string =>
  [
    "import { createContext } from 'react';",
    flag,
    'export const Theme = createContext(1);',
    'if (isDev) {',
    "  Theme.displayName = 'Theme';",
    '}',
    ...more,
  ].join('\n');

function ported(name: string, code: string): string {
  const files = { 'index.ts': code };
  const { outDir } = portSource(`flag-${name}`, files, PORT_TARGET.vueSfc);
  return readFileSync(join(outDir, 'index.ts'), 'utf8');
}

describe('the flag a dropped `displayName` block read', () => {
  const PLAIN = "const isDev = process.env.NODE_ENV !== 'production';";

  it('goes with the block, so the port declares nothing it never reads', () => {
    expect(ported('only', named(PLAIN))).not.toContain('isDev');
  });

  it.each([
    [
      'other code reads it',
      named(PLAIN, 'export const dev = (): boolean => isDev;'),
    ],
    ['it is exported', named(`export ${PLAIN}`)],
    ['its value comes from a call', named('const isDev = register();')],
  ])('stays while %s', (title, code) => {
    expect(ported(title.replaceAll(' ', '-'), code)).toContain('const isDev');
  });
});
