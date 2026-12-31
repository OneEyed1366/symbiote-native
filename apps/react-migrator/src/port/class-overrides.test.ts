// A method that calls its own name on `super` overrides it, so a strict port has to say `override`
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { PORT_TARGET } from './port-package';
import type { IPortTarget } from './port-package';
import { portSource } from './rules-harness';

const SOURCE = [
  "import { Base } from './base';",
  'export class Child extends Base {',
  '  describe(): string {',
  '    return super.describe();',
  '  }',
  '  own(): string {',
  "    return 'own';",
  '  }',
  '  other(): string {',
  '    return super.describe();',
  '  }',
  '}',
].join('\n');

const BASE = [
  'export class Base {',
  "  describe(): string { return 'base'; }",
  '}',
].join('\n');

function portedChild(name: string, target: IPortTarget): string {
  const files = { 'index.ts': SOURCE, 'base.ts': BASE };
  const { outDir, entryOut } = portSource(name, files, target);
  return readFileSync(join(outDir, entryOut), 'utf8');
}

describe.each([PORT_TARGET.react, PORT_TARGET.vueSfc, PORT_TARGET.solid])(
  'the class members of a %s port',
  target => {
    it('mark a method that calls the same name on super', () => {
      expect(portedChild(`override-${target}`, target)).toContain(
        'override describe()',
      );
    });

    it('leave a method that has no such call alone', () => {
      const code = portedChild(`override-keep-${target}`, target);

      expect(code).not.toContain('override own()');
      expect(code).not.toContain('override other()');
    });
  },
);
