// Mixed config boxes keep callback contextual types; unused Svelte type imports are dropped
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { babelTypes as t } from '../../source-graph';
import '../../slow-compile.fixture';
import { printCode } from '../codegen';
import { PORT_TARGET } from '../port-package';
import { portSource } from '../rules-harness';
import { svelteSfcDialect } from './dialect';
import { SVELTE_API, svelteImportLines, svelteReactivity } from './reactivity';

const boxCode = (
  body: Parameters<ReturnType<typeof svelteReactivity>['box']>[0]['body'],
) =>
  printCode(
    svelteReactivity().box({
      body,
      returnType: null,
    }),
  );

describe('svelteReactivity.box', () => {
  it('wraps non-callback properties in getters so callback parameters keep contextual types', () => {
    const body = t.objectExpression([
      t.objectProperty(
        t.identifier('enabled'),
        t.binaryExpression(
          '!==',
          t.identifier('disabled'),
          t.booleanLiteral(true),
        ),
      ),
      Object.assign(
        t.objectProperty(
          t.identifier('simultaneousWith'),
          t.identifier('simultaneousWith'),
        ),
        { shorthand: true },
      ),
      t.objectProperty(
        t.identifier('onBegin'),
        t.arrowFunctionExpression(
          [t.identifier('event')],
          t.blockStatement([]),
        ),
      ),
    ]);
    const code = boxCode(body);
    expect(code).toContain('current: {');
    expect(code).not.toContain('get current()');
    expect(code).toContain('get enabled()');
    expect(code).toContain('return disabled !== true;');
    expect(code).toContain('get simultaneousWith()');
    expect(code).toContain('return simultaneousWith;');
    expect(code).toContain('onBegin: event => {}');
  });

  it('keeps get current() for plain value objects without callbacks', () => {
    const body = t.objectExpression([
      t.objectProperty(t.identifier('enabled'), t.booleanLiteral(true)),
    ]);
    const code = boxCode(body);
    expect(code).toContain('get current()');
  });

  it('keeps get current() when a config object uses spread syntax', () => {
    const body = t.objectExpression([
      t.spreadElement(t.identifier('rest')),
      t.objectProperty(
        t.identifier('onBegin'),
        t.arrowFunctionExpression(
          [t.identifier('event')],
          t.blockStatement([]),
        ),
      ),
    ]);
    const code = boxCode(body);
    expect(code).toContain('get current()');
  });

  it('keeps pure handler objects as direct properties on current', () => {
    const body = t.objectExpression([
      t.objectProperty(
        t.identifier('onBegin'),
        t.arrowFunctionExpression(
          [t.identifier('event')],
          t.blockStatement([]),
        ),
      ),
    ]);
    const code = boxCode(body);
    expect(code).toContain('current: {');
    expect(code).toContain('onBegin: event => {}');
    expect(code).not.toContain('get current()');
  });
});

describe('svelteImportLines', () => {
  it('filters out unused type APIs when typeNames is provided', () => {
    const apis = new Set([SVELTE_API.snippet, SVELTE_API.component]);
    expect(svelteImportLines(apis, new Set([SVELTE_API.component]))).toEqual([
      "import type { Component } from 'svelte';",
    ]);
    expect(svelteImportLines(new Set([SVELTE_API.snippet]), new Set())).toEqual(
      [],
    );
  });

  it('keeps all APIs when typeNames is omitted', () => {
    expect(svelteImportLines(new Set([SVELTE_API.snippet]))).toEqual([
      "import type { Snippet } from 'svelte';",
    ]);
  });
});

describe('svelte dialect Snippet import filtering', () => {
  it('omits Snippet from importLines when typeNames does not reference it', () => {
    const dialect = svelteSfcDialect();
    dialect.reactivity().elementType();
    expect(dialect.importLines(new Set(), new Set())).toEqual([]);
    expect(
      dialect.importLines(new Set(), new Set([SVELTE_API.snippet])),
    ).toEqual(["import type { Snippet } from 'svelte';"]);
  });

  it('keeps Snippet when emitted script references it in $props()', () => {
    const FILES = {
      'index.ts': "export { Wrapper } from './Wrapper';",
      'Wrapper.tsx': [
        "import type { PropsWithChildren } from 'react';",
        "import type { ViewProps } from 'react-native';",
        'import { View } from "react-native";',
        'export const Wrapper = ({ children, ...rest }: PropsWithChildren<ViewProps> & { ref?: { current: unknown } }) => (',
        '  <View {...rest}>{children}</View>',
        ');',
      ].join('\n'),
    };
    const { outDir } = portSource(
      'svelte-used-snippet',
      FILES,
      PORT_TARGET.svelte,
    );
    const svelte = readFileSync(join(outDir, 'Wrapper.svelte'), 'utf8');
    expect(svelte).toMatch(
      /import type \{[^}]*\bSnippet\b[^}]*\} from 'svelte'/,
    );
    expect(svelte).toContain('children?: Snippet;');
  });
});
