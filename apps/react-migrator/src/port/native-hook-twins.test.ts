// A hook `react-native` ships is read from the adapter under the name the adapter gives it
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = [
  "import { useColorScheme } from 'react-native';",
  'export function useIsDark(): boolean {',
  '  const scheme = useColorScheme();',
  "  return scheme === 'dark';",
  '}',
].join('\n');

const portedCode = (name: string, target: Parameters<typeof portSource>[2]) => {
  const ported = portSource(name, { 'index.ts': SOURCE }, target);
  const code = readdirSync(ported.outDir)
    .filter(file => file.startsWith('index.'))
    .map(file => readFileSync(join(ported.outDir, file), 'utf8'))
    .join('\n');
  return { ported, code };
};

describe('useColorScheme of react-native', () => {
  it('is createColorScheme in the port to solid, under the name the source calls', () => {
    const { ported, code } = portedCode('twin-solid', PORT_TARGET.solid);

    expect(statusOf(ported, 'useIsDark')).toBe('ported');
    expect(code).toContain('createColorScheme as useColorScheme');
    expect(code).not.toContain("from 'react-native'");
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('is the signal of ColorSchemeService in the port to angular', () => {
    const { ported, code } = portedCode('twin-angular', PORT_TARGET.angular);

    expect(statusOf(ported, 'useIsDark')).toBe('ported');
    expect(code).toContain('inject(ColorSchemeService).colorScheme');
    expect(code).not.toContain("from 'react-native'");
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx, PORT_TARGET.svelte])(
    'stays a plain import of the adapter in the port to %s',
    target => {
      const { code } = portedCode(`twin-${target}`, target);

      expect(code).toContain('useColorScheme');
      expect(code).not.toContain("from 'react-native'");
    },
  );
});
