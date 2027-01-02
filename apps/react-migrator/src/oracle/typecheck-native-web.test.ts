import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { addedErrors, typecheckPort } from './typecheck';

const SCRATCH = fileURLToPath(
  new URL('../../.ports/typecheck-native-web', import.meta.url),
);

function copyWith(files: Record<string, string>): string {
  const outDir = join(
    SCRATCH,
    `case-${Math.random().toString(36).slice(2, 10)}`,
  );
  rmSync(outDir, { recursive: true, force: true });
  for (const [name, code] of Object.entries(files)) {
    const path = join(outDir, name);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, code);
  }
  return outDir;
}

describe('native oracle scoping of web-only modules', () => {
  const files = {
    'index.ts': [
      "import type { PropsRef } from './web/interfaces';",
      "import type RNGestureHandlerModuleWeb from './RNGestureHandlerModule.web';",
      'export type KeptType = PropsRef & { mod?: RNGestureHandlerModuleWeb };',
      'export const wrongAtNativeSite: PropsRef = { current: "not-a-number" };',
    ].join('\n'),
    'web/interfaces.ts': [
      'export interface PropsRef { current: number }',
      'const domNode = document.querySelector("div")?.getAttribute("id");',
      'export const fromDom: string | null | undefined = domNode;',
    ].join('\n'),
    'RNGestureHandlerModule.web.ts': [
      'export default class ModuleWeb { init(view: Element): void { view.nodeName; } }',
    ].join('\n'),
    'components/Button.tsx': "export const wrong: number = 'bad button prop';",
    'KeyboardExtender.ts': "export const wrongK: number = 'bad extender';",
  };

  it('leaves implementation errors of *.web.* and web/ out of native diagnostics', () => {
    const outDir = copyWith(files);

    for (const platform of ['ios', 'android'] as const) {
      for (const entry of [undefined, 'index.ts']) {
        const errors = typecheckPort(
          outDir,
          'solid',
          {},
          { platform, ...(entry === undefined ? {} : { entry }) },
        );
        expect(errors.some(e => e.includes('web/interfaces.ts:'))).toBe(false);
        expect(
          errors.some(e => e.includes('RNGestureHandlerModule.web.ts:')),
        ).toBe(false);
      }
    }
  });

  it('still checks native usage of exported web types and native files', () => {
    const outDir = copyWith(files);
    const errors = typecheckPort(outDir, 'solid', {}, { platform: 'ios' });
    const joined = errors.join('\n');

    expect(joined).toContain('index.ts:');
    expect(joined).toContain(
      "Type 'string' is not assignable to type 'number'",
    );
    expect(joined).toContain("components/Button.tsx: Type 'string'");
    expect(joined).toContain("KeyboardExtender.ts: Type 'string'");
    expect(addedErrors(errors, [])).toHaveLength(errors.length);
  });

  it('reports web module diagnostics when asked for a non-native check shape', () => {
    const outDir = copyWith({
      'index.ts': "export const n: number = 'still wrong on native';",
    });
    expect(typecheckPort(outDir, 'solid')).toEqual([
      expect.stringContaining("index.ts: Type 'string'"),
    ]);
  });
});

describe('DOM-less ambient globals of the Solid oracle', () => {
  it('types guarded window/navigator and HTMLDivElement.setAttribute without DOM lib', () => {
    const outDir = copyWith({
      'useIsomorphicLayoutEffect.ts': [
        'export const isDOM = !!(',
        "  typeof window !== 'undefined' &&",
        "  typeof window.document !== 'undefined' &&",
        "  typeof window.document.createElement !== 'undefined'",
        ');',
        'export const isRN =',
        "  typeof navigator !== 'undefined' && navigator.product === 'ReactNative';",
      ].join('\n'),
      'setText.ts': [
        'export function mark(node: unknown): void {',
        "  (node as unknown as HTMLDivElement)?.setAttribute('rnghtext', 'true');",
        '}',
      ].join('\n'),
      'view.tsx': [
        "import type { JSX } from '@symbiote-native/solid/jsx-runtime';",
        'export const Good = (): JSX.Element => <view id="kept" />;',
      ].join('\n'),
    });

    expect(typecheckPort(outDir, 'solid', {}, { platform: 'ios' })).toEqual([]);
  });

  it('does not declare global document or make JSX props untyped', () => {
    const outDir = copyWith({
      'bare-doc.ts': "export const el = document.createElement('div');",
      'view.tsx': [
        "import type { JSX } from '@symbiote-native/solid/jsx-runtime';",
        'export const Bad = (): JSX.Element => <view id={123} />;',
      ].join('\n'),
    });
    const joined = typecheckPort(outDir, 'solid', {}, { platform: 'ios' }).join(
      '\n',
    );

    expect(joined).toContain("bare-doc.ts: Cannot find name 'document'");
    expect(joined).toContain('view.tsx:');
  });
});
