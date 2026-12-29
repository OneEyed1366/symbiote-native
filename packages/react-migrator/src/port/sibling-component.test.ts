// A component imported from a sibling-ported package is rewritten, not refused as React-only
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { PORT_TARGET } from './port-package';
import type { IPortTarget } from './port-package';
import { portSource } from './rules-harness';

const COMPONENT_SOURCE = [
  "import React from 'react';",
  "import { Asset } from 'expo-asset';",
  'export function Preview(props: { uri?: string }) {',
  '  return <Asset uri={props.uri} />;',
  '}',
].join('\n');

const SIBLINGS = { 'expo-asset': '@symbiote-native/asset' };

const ALL_TARGETS: IPortTarget[] = [
  PORT_TARGET.react,
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

function portComponent(
  name: string,
  target: IPortTarget,
  siblings?: Record<string, string>,
) {
  const result = portSource(name, { 'index.tsx': COMPONENT_SOURCE }, target, {
    siblings,
  });
  const refused = result.entries.filter(entry => entry.status === 'refused');
  return { ...result, refused };
}

function allOutput(
  outDir: string,
  entryOut: string,
  entries: { status: string; name: string }[],
): string {
  const parts: string[] = [];
  for (const file of [entryOut]) {
    try {
      parts.push(readFileSync(join(outDir, file), 'utf8'));
    } catch {
      // Refused entries are not emitted
    }
  }
  for (const suffix of ['.vue', '.svelte']) {
    for (const entry of entries) {
      if (entry.status !== 'ported') continue;
      try {
        parts.push(
          readFileSync(join(outDir, `${entry.name}${suffix}`), 'utf8'),
        );
      } catch {
        // Not every target emits an SFC file per entry
      }
    }
  }
  return parts.join('\n');
}

describe('component imported from a sibling-ported package', () => {
  it.each(ALL_TARGETS)(
    'ports without refusing and imports from the sibling package for %s',
    target => {
      const { outDir, entryOut, entries, refused } = portComponent(
        `sibling-comp-${target}`,
        target,
        SIBLINGS,
      );

      expect(refused).toEqual([]);
      const code = allOutput(outDir, entryOut, entries);
      expect(code).toMatch(/from ['"]@symbiote-native\/asset['"]/);
      expect(code).not.toMatch(/from ['"]expo-asset['"]/);
      expect(code).toContain('Asset');
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
    'still refuses an unlisted third-party component for %s',
    target => {
      const { refused } = portComponent(
        `sibling-comp-unlisted-${target}`,
        target,
      );

      expect(refused.length).toBeGreaterThan(0);
      expect(
        refused.some(entry =>
          entry.reason?.includes('renders a React component'),
        ),
      ).toBe(true);
    },
  );
});
