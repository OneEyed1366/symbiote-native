import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'loads the Vue animation package inside the original optional require in %s',
  target => {
    const port = portSource(
      `vue-reanimated-require-${target}`,
      {
        'index.ts': `
        export function load() {
          try { return require('react-native-reanimated'); }
          catch { return undefined; }
        }
      `,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    const result = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(result).toMatch(
      /try\s*\{\s*return require\(["']@symbiote-native\/reanimated\/vue["']\)/,
    );
  },
);

it.each([PORT_TARGET.react, PORT_TARGET.solid])(
  'leaves another target’s optional require untouched in %s',
  target => {
    const port = portSource(
      `other-reanimated-require-${target}`,
      {
        'index.ts': `export function load() { return require('react-native-reanimated'); }`,
      },
      target,
    );
    const result = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(result).toContain('react-native-reanimated');
    expect(result).not.toContain('@symbiote-native/reanimated/vue');
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'leaves a locally defined require untouched in %s',
  target => {
    const port = portSource(
      `vue-reanimated-shadowed-${target}`,
      {
        'index.ts': `
        export function load(require: (name: string) => string) {
          return require('react-native-reanimated');
        }
      `,
      },
      target,
    );
    const result = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(result).toContain('react-native-reanimated');
    expect(result).not.toContain('@symbiote-native/reanimated/vue');
  },
);
