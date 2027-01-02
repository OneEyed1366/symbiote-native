// What upstream told tsc to pass over has to stay passed over in a port
import { readFileSync } from 'node:fs';
import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { filesUnder } from '../source-graph';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.ts': [
    '// @ts-ignore -- the package is optional',
    "import type { Optional } from 'not-installed';",
    'export const keep = (value: Optional): Optional => value;',
    'export function count(): number {',
    '  // @ts-expect-error: upstream hands out a string here',
    "  return 'none';",
    '}',
  ].join('\n'),
};

// A line comment printed into a template or markup swallows the rest of its line
const COMPONENT = {
  'index.tsx': [
    "import { View } from 'react-native';",
    'export function Box({ name }: { name: string }) {',
    '  return (',
    '    <View',
    '      testID={',
    '        // @ts-ignore',
    '        name',
    '      }',
    '    />',
    '  );',
    '}',
  ].join('\n'),
};

// Angular refuses this component whole, so it has no markup of it to check
const MARKUP_TARGETS = [PORT_TARGET.vueSfc, PORT_TARGET.svelte] as const;

describe('a type directive inside the markup of a component', () => {
  it.each(MARKUP_TARGETS)('stays out of the %s port', target => {
    const { outDir } = portSource(
      `directive-markup-${target}`,
      COMPONENT,
      target,
    );

    const written = filesUnder(outDir)
      .filter(file => !file.endsWith('.json'))
      .map(file => readFileSync(file, 'utf8'))
      .join('\n');

    expect(written).toContain('name');
    expect(written).not.toContain('@ts-ignore');
  });
});

describe('an upstream assertion in a typed component script', () => {
  it.each(MARKUP_TARGETS)('keeps the imported type on %s', target => {
    const { outDir } = portSource(
      `typed-script-assertion-${target}`,
      {
        'index.tsx': `
        import { View } from 'react-native';
        import type { ISource } from './source';
        export function Box({ data }: { data: object | null }) {
          const size = typeof data === 'object' ? Object.entries(data as ISource).length : 0;
          return <View testID={String(size)} />;
        }
      `,
        'source.ts': 'export type ISource = { uri: string };',
      },
      target,
    );

    expect(typecheckPort(outDir, target)).toEqual([]);
  });
});

describe('the type directives of upstream', () => {
  it.each(Object.values(PORT_TARGET))(
    'keep their lines passing in the %s port',
    target => {
      const { outDir } = portSource(`directives-${target}`, FILES, target);

      expect(typecheckPort(outDir, target)).toEqual([]);
    },
  );
});
