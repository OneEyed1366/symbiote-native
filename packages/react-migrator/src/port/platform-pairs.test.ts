// Upstream's build takes the types of `X.ts` and a phone's bundle takes the code of `X.native.ts`
import { existsSync, readFileSync } from 'node:fs';
import '../slow-compile.fixture';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

// Only the web file declares `rename`, as upstream's `resolveAssetSource` pair does
const PAIR = {
  'index.ts': [
    "import where from './where';",
    'export function shout(): string {',
    '  where.rename(name => name.toUpperCase());',
    '  return where();',
    '}',
    'export { where };',
  ].join('\n'),
  'where.ts': [
    "let label = 'web';",
    'const where = Object.assign(() => label, {',
    '  rename: (next: (name: string) => string): void => {',
    '    label = next(label);',
    '  },',
    '});',
    'export default where;',
  ].join('\n'),
  'where.native.ts': [
    "const where: () => string = () => 'phone';",
    'export default where;',
  ].join('\n'),
};

const read = (dir: string, path: string): string =>
  readFileSync(join(dir, path), 'utf8');

describe('a `.native` file beside a plain one of the same name', () => {
  it.each(Object.values(PORT_TARGET))(
    'both stay, so the %s port type-checks against the plain one',
    target => {
      const { outDir } = portSource(`pair-${target}`, PAIR, target);

      expect(read(outDir, 'where.native.ts')).toContain('phone');
      expect(read(outDir, 'where.ts')).toContain('web');
      expect(typecheckPort(outDir, target)).toEqual([]);
    },
  );

  // Naming the `.native` file would hand it to tsc and to a web bundle alike
  // A port writes the name of a re-export itself, where it copies the name of an import
  it('is re-exported by the plain name, which each build resolves itself', () => {
    const files = {
      'index.ts': "export * from './where';",
      'where.ts': "export const where = (): string => 'web';",
      'where.native.ts': "export const where = (): string => 'phone';",
    };

    const { outDir } = portSource('pair-specifier', files, PORT_TARGET.vueSfc);

    expect(read(outDir, 'index.ts')).toMatch(/from ["']\.\/where["']/);
  });

  it('takes the plain name when it has no such neighbour', () => {
    const files = {
      'index.ts': "export { where } from './where';",
      'where.native.ts': "export const where = 'phone';",
    };

    const { outDir } = portSource('pair-lone', files, PORT_TARGET.vueSfc);

    expect(read(outDir, 'where.ts')).toContain('phone');
    expect(existsSync(join(outDir, 'where.native.ts'))).toBe(false);
  });

  // Two files of React code could both emit `Name.vue`, or a rune file Metro would not compile
  it('replaces the plain one when either of them imports React', () => {
    const files = {
      'index.ts': "export { useWhere } from './where';",
      'where.ts': "export const useWhere = (): string => 'web';",
      'where.native.ts': [
        "import { useState } from 'react';",
        'export function useWhere(): string {',
        "  const [where] = useState('phone');",
        '  return where;',
        '}',
      ].join('\n'),
    };

    const { outDir } = portSource('pair-react', files, PORT_TARGET.solid);

    expect(read(outDir, 'where.ts')).toContain('phone');
    expect(existsSync(join(outDir, 'where.native.ts'))).toBe(false);
  });
});
