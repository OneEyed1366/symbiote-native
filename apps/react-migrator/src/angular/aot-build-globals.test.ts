import '@angular/compiler';
import '../slow-compile.fixture';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAngularPort } from './aot-build';

const temps: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('buildAngularPort ambient declarations', () => {
  it('loads unimported global.d.ts declarations under sourceDir', () => {
    const sourceDir = makeTempDir('sym-aot-globals-');
    writeFileSync(
      join(sourceDir, 'global.d.ts'),
      `export {};
declare global {
  var _setGestureStateSync: ((handlerTag: number, state: number) => void) | undefined;
  var _setGestureStateAsync: ((handlerTag: number, state: number) => void) | undefined;
  var __RNGH_UI_WORKLET_RUNTIME_HOLDER: object | undefined;
}
`,
    );
    writeFileSync(
      join(sourceDir, 'index.ts'),
      `export function setState(tag: number, state: number): void {
  if (globalThis._setGestureStateSync) {
    globalThis._setGestureStateSync(tag, state);
  } else if (globalThis._setGestureStateAsync) {
    globalThis._setGestureStateAsync(tag, state);
  }
  globalThis.__RNGH_UI_WORKLET_RUNTIME_HOLDER = undefined;
}
`,
    );
    const outDir = makeTempDir('sym-aot-globals-out-');
    expect(() =>
      buildAngularPort(sourceDir, ['index.ts'], outDir),
    ).not.toThrow();
  });

  it('still reports TS7017 globalThis errors when global.d.ts is absent', () => {
    const sourceDir = makeTempDir('sym-aot-no-globals-');
    const outDir = makeTempDir('sym-aot-no-globals-out-');
    writeFileSync(
      join(sourceDir, 'index.ts'),
      `export function setState(tag: number, state: number): void {
  if (globalThis._setGestureStateSync) {
    globalThis._setGestureStateSync(tag, state);
  }
}
`,
    );
    expect(() => buildAngularPort(sourceDir, ['index.ts'], outDir)).toThrow(
      /typeof globalThis/,
    );
  });
});
