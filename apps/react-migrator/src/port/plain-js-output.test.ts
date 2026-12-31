import '../slow-compile.fixture';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid, PORT_TARGET.react])(
  'plain JavaScript on %s',
  target => {
    it('converts an annotated Flow entry to TypeScript', () => {
      const port = portSource(
        `annotated-flow-output-${target}`,
        {
          'index.js':
            '// @flow\nexport function join(value: string): string { return value + "!"; }',
        },
        target,
      );
      expect(port.entryOut).toBe('index.ts');
      expect(readFileSync(join(port.outDir, port.entryOut), 'utf8')).toContain(
        'value: string',
      );
    });

    it('type-checks a Flow module importing a plain JavaScript helper', () => {
      const port = portSource(
        `flow-imports-js-${target}`,
        {
          'index.js':
            "// @flow\nimport { getUUID } from './uuid'; export function id(): string { return getUUID(); }",
          'uuid.js': "export function getUUID() { return 'abc'; }",
        },
        target,
      );
      expect(existsSync(join(port.outDir, 'uuid.js'))).toBe(true);
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('checks the inferred return type of an imported JavaScript helper', () => {
      const port = portSource(
        `flow-imports-js-type-${target}`,
        {
          'index.js':
            "// @flow\nimport { getUUID } from './uuid'; export function id(): number { return getUUID(); }",
          'uuid.js': "export function getUUID() { return 'abc'; }",
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toContainEqual(
        expect.stringContaining(
          "Type 'string' is not assignable to type 'number'",
        ),
      );
    });

    it('preserves JSDoc on a ported JavaScript entry', () => {
      const port = portSource(
        `plain-js-doc-${target}`,
        {
          'index.js':
            '/** @param {string} value */\nexport function join(value) { return value + "!"; }',
        },
        target,
      );
      expect(readFileSync(join(port.outDir, port.entryOut), 'utf8')).toContain(
        '@param {string} value',
      );
    });

    it('keeps an untyped native module helper as JavaScript', () => {
      const port = portSource(
        `plain-js-native-import-${target}`,
        {
          'index.js': "export { getModule } from './native';",
          'native.js':
            "import { TurboModuleRegistry } from 'react-native'; let cached = null; export function getModule() { if (!cached) cached = TurboModuleRegistry.get('Demo'); return cached; }",
        },
        target,
      );
      expect(existsSync(join(port.outDir, 'native.js'))).toBe(true);
      expect(
        typecheckPort(port.outDir, target).filter(error =>
          error.includes('native.'),
        ),
      ).toEqual([]);
    });

    it('keeps a helper with an import as JavaScript and preserves JSDoc', () => {
      const port = portSource(
        `plain-js-output-${target}`,
        {
          'index.js': "import { join } from './helper'; export { join };",
          'helper.js':
            'import { suffix } from "./suffix";\n/** @param {string} value */\nexport function join(value) { return value + suffix; }',
          'suffix.js': 'export const suffix = "!";',
        },
        target,
      );
      const helper = join(port.outDir, 'helper.js');
      expect(existsSync(helper)).toBe(true);
      expect(readFileSync(helper, 'utf8')).toContain('@param {string} value');
    });

    it('keeps an untyped helper with catch blocks free of strict TypeScript errors', () => {
      const port = portSource(
        `plain-js-untyped-catch-${target}`,
        {
          'index.js': "export { safeParse } from './helper';",
          'helper.js':
            'export function safeParse(value) { try { return Number(value); } catch (e) { return e.message; } }',
        },
        target,
      );
      expect(existsSync(join(port.outDir, 'helper.js'))).toBe(true);
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });
  },
);

describe('plain JavaScript platform twins on react', () => {
  it('promotes a plain JavaScript twin to tsx when a platform variant contains JSX', () => {
    const port = portSource(
      'plain-js-jsx-platform-twin-react',
      {
        'index.js': "export { Box } from './box';",
        'box.js': 'export function Box() { return null; }',
        'box.ios.js':
          "import { View } from 'react-native'; export function Box() { return <View />; }",
      },
      PORT_TARGET.react,
    );
    expect(existsSync(join(port.outDir, 'box.tsx'))).toBe(true);
    expect(existsSync(join(port.outDir, 'box.ios.tsx'))).toBe(true);
  });
});
