// A component that draws nothing and lives on its effects is still a component on every target
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

const WATCH = [
  "import { useEffect } from 'react';",
  'declare function start(label: string): void;',
  'declare function stop(label: string): void;',
  'export function Watch({ label }: { label: string }): null {',
  '  useEffect(() => {',
  '    start(label);',
  '    return () => stop(label);',
  '  }, [label]);',
  '  return null;',
  '}',
].join('\n');

// A markup of `null` would paint an empty text node on a phone, so the file has no markup at all
describe.each([
  [PORT_TARGET.vueSfc, 'Watch.vue'],
  [PORT_TARGET.svelte, 'Watch.svelte'],
])('the component file of %s', (target, file) => {
  it('has no `null` in its markup', () => {
    const ported = portSource(
      `headless-markup-${target}`,
      { 'index.ts': WATCH },
      target,
    );

    const component = readFileSync(join(ported.outDir, file), 'utf8');
    const markup = component.slice(component.lastIndexOf('</script>'));
    expect(markup).not.toContain('null');
  });
});

// An ambient name exists in no module, so a component file cannot import it
const AMBIENT = [
  "import { useEffect } from 'react';",
  'declare const LIMIT: number;',
  'declare function report(limit: number): void;',
  'export function Report(): null {',
  '  useEffect(() => report(LIMIT), []);',
  '  return null;',
  '}',
].join('\n');

// `declare` is legal only at module level, which each file format opens with its own tag
describe.each([
  [PORT_TARGET.vueSfc, 'Report.vue', '<script lang="ts">'],
  [PORT_TARGET.svelte, 'Report.svelte', '<script module lang="ts">'],
])(
  'a global the module only declares, in a %s port',
  (target, file, moduleTag) => {
    it('is declared by the component file and imported by nothing', () => {
      const ported = portSource(
        `headless-ambient-${target}`,
        { 'index.ts': AMBIENT },
        target,
      );
      const component = readFileSync(join(ported.outDir, file), 'utf8');
      const declarations = [
        'declare const LIMIT: number;',
        'declare function report(limit: number): void;',
      ].join('\n');

      expect(component).toContain(`${moduleTag}\n${declarations}\n</script>`);
      expect(component).not.toMatch(/import \{[^}]*LIMIT/);
    });
  },
);

// Without a view the inputs of one (`style`, `role`) mean nothing, so a prop may take their name
describe('a component with no view and a prop named like a view input', () => {
  const STYLED = [
    "import { useEffect } from 'react';",
    'declare function paint(style: string): void;',
    "export function Paint({ style }: { style: 'light' | 'dark' }): null {",
    '  useEffect(() => paint(style), [style]);',
    '  return null;',
    '}',
  ].join('\n');

  it.each(TARGETS)('is ported to %s, and type-checks', target => {
    const ported = portSource(
      `headless-style-${target}`,
      { 'index.ts': STYLED },
      target,
    );

    expect(statusOf(ported, 'Paint')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe('a component that returns null and runs effects', () => {
  it.each(TARGETS)('is ported to %s, and type-checks', target => {
    const ported = portSource(
      `headless-${target}`,
      { 'index.ts': WATCH },
      target,
    );

    expect(statusOf(ported, 'Watch')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
