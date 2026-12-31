// A package already ported by hand is imported by name from a port, in place of its upstream
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { PORT_TARGET } from './port-package';
import type { IPortTarget } from './port-package';
import { portSource } from './rules-harness';

const SOURCE = [
  "import { Asset } from 'expo-asset';",
  "import type { Asset as IUpstreamAsset } from 'expo-asset';",
  'export function resolve(module: number): IUpstreamAsset {',
  '  return Asset.fromModule(module);',
  '}',
].join('\n');

const SIBLINGS = { 'expo-asset': '@symbiote-native/asset' };

function ported(
  name: string,
  target: IPortTarget,
  siblings?: Record<string, string>,
): string {
  const { outDir, entryOut } = portSource(
    name,
    { 'index.ts': SOURCE },
    target,
    { siblings },
  );
  return readFileSync(join(outDir, entryOut), 'utf8');
}

// Our packages spell a type `IName` where upstream wrote `Name`; the sibling's exports say which
const TYPED = (name: string, from: string): string =>
  [
    `import type { ${name} } from '${from}';`,
    `export type IHeld = ${name};`,
  ].join('\n');

function portedTypes(
  name: string,
  target: IPortTarget,
  source: string,
  siblings: Record<string, string>,
): string {
  const { outDir, entryOut } = portSource(
    name,
    { 'index.ts': source },
    target,
    {
      siblings,
    },
  );
  return readFileSync(join(outDir, entryOut), 'utf8');
}

const TARGETS = [
  PORT_TARGET.react,
  PORT_TARGET.vueSfc,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe.each(TARGETS)(
  'the port for %s of an import of a sibling package',
  target => {
    it('imports our package where upstream had it', () => {
      const out = ported(`sibling-${target}`, target, SIBLINGS);

      expect(out).toMatch(/from ["']@symbiote-native\/asset["']/);
      expect(out).not.toMatch(/from ["']expo-asset["']/);
    });

    it('imports the `I` name of a type the sibling spells that way, under the name upstream wrote', () => {
      const out = portedTypes(
        `sibling-i-${target}`,
        target,
        TYPED('WebBrowserAuthSessionResult', 'expo-web-browser'),
        { 'expo-web-browser': '@symbiote-native/web-browser' },
      );

      expect(out).toMatch(
        /IWebBrowserAuthSessionResult as WebBrowserAuthSessionResult/,
      );
    });

    it('renames a type read off a namespace import the same way', () => {
      const out = portedTypes(
        `sibling-ns-${target}`,
        target,
        [
          "import * as WebBrowser from 'expo-web-browser';",
          'export type IHeld = WebBrowser.WebBrowserAuthSessionResult;',
          'export const open = WebBrowser.openAuthSessionAsync;',
          // A variable's annotation inside a method is not a reference Babel's scope lists
          'export class Run {',
          '  async go() {',
          '    let result: WebBrowser.WebBrowserAuthSessionResult;',
          "    result = await WebBrowser.openAuthSessionAsync('a', 'b');",
          '    return result;',
          '  }',
          '}',
        ].join('\n'),
        { 'expo-web-browser': '@symbiote-native/web-browser' },
      );

      expect(out).toContain('WebBrowser.IWebBrowserAuthSessionResult');
      expect(out).not.toMatch(/WebBrowser\.WebBrowserAuthSessionResult/);
      expect(out).toContain('WebBrowser.openAuthSessionAsync');
    });

    // `object`, not `unknown`: upstream spreads such an option, which only an object type allows
    it('types as `object` a type the sibling leaves out, and imports nothing for it', () => {
      const out = portedTypes(
        `sibling-missing-${target}`,
        target,
        [
          "import type { WebBrowserWindowFeatures } from 'expo-web-browser';",
          'export type IOptions = { windowFeatures?: WebBrowserWindowFeatures };',
        ].join('\n'),
        { 'expo-web-browser': '@symbiote-native/web-browser' },
      );

      expect(out).toContain('windowFeatures?: object');
      expect(out).not.toContain('WebBrowserWindowFeatures');
    });

    it('keeps a name the sibling exports as written', () => {
      const out = portedTypes(
        `sibling-same-${target}`,
        target,
        TYPED('AssetMetadata', 'expo-asset'),
        SIBLINGS,
      );

      expect(out).toMatch(/import type \{ AssetMetadata \} from/);
      expect(out).not.toContain('IAssetMetadata');
    });

    it('keeps upstream when no sibling is named', () => {
      const out = ported(`sibling-none-${target}`, target);

      expect(out).toMatch(/from ["']expo-asset["']/);
      expect(out).not.toContain('@symbiote-native/asset');
    });
  },
);
