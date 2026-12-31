// Keep a Svelte component merged with a same-named exported type free of a duplicate local import
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { PORT_TARGET } from '../port-package';
import { portSource } from '../rules-harness';

const FILES = {
  'index.ts': "export * from './Text';",
  'Text.tsx': [
    "import React from 'react';",
    "import { Text as RNText, type TextProps as RNTextProps } from 'react-native';",
    '',
    'export const LegacyText = (props: RNTextProps) => {',
    '  return <RNText {...props} />;',
    '};',
    '',
    'export type LegacyText = typeof LegacyText & RNText;',
  ].join('\n'),
};

describe('a svelte component merged with an exported type of the same name', () => {
  const { outDir } = portSource(
    'svelte-merged-type-export',
    FILES,
    PORT_TARGET.svelte,
  );
  const code = readFileSync(join(outDir, 'Text.ts'), 'utf8');

  it('does not add a duplicate local import for the re-exported component', () => {
    expect(code).not.toMatch(/^import LegacyText from /m);
    expect(code).toMatch(/export const LegacyText = _LegacyText;/);
    expect(code).toMatch(
      /export type LegacyText = typeof LegacyText & RNText;/,
    );
  });

  it('passes typecheck without merged declaration errors in Text.ts', () => {
    const errors = typecheckPort(outDir, PORT_TARGET.svelte).filter(
      line =>
        line.startsWith('Text.ts:') ||
        line.includes('Individual declarations in merged declaration'),
    );
    expect(errors).toEqual([]);
  });
});
