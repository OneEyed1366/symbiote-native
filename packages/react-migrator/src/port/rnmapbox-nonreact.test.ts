import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portPackage } from './port-package';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('wave2a static assets and rnmapbox non-react root causes', () => {
  it('copies static binary image assets verbatim from srcDir to outDir', () => {
    const root = mkdtempSync(join(tmpdir(), 'symbiote-assets-'));
    tempDirs.push(root);
    const srcDir = join(root, 'src');
    const outDir = join(root, 'out');
    mkdirSync(join(srcDir, 'assets'), { recursive: true });
    writeFileSync(join(srcDir, 'index.ts'), 'export const value = 1;\n');
    writeFileSync(join(srcDir, 'assets', 'png.d.ts'), 'declare module "*.png";\n');
    writeFileSync(join(srcDir, 'assets', 'heading.png'), PNG_BYTES);

    const report = portPackage(srcDir, outDir, PORT_TARGET.react);
    const copied = join(outDir, 'assets', 'heading.png');
    expect(existsSync(copied)).toBe(true);
    expect(readFileSync(copied)).toEqual(PNG_BYTES);
    expect(report.files).toContain(join('assets', 'heading.png'));
  });

  it('keeps React Component type references in non-react ports', () => {
    const files = {
      'index.ts': `export { type NativeRefType, nativeRef } from './nativeRef';`,
      'nativeRef.ts': `
import { type RefObject, type Component, type MutableRefObject } from 'react';
import { type NativeMethods, type HostComponent } from 'react-native';

export type NativeRefType<P> = MutableRefObject<
  (Component<P> & Readonly<NativeMethods>) | null
>;

export function nativeRef<P extends {}>(
  c: RefObject<HostComponent<P> | null>,
): MutableRefObject<(Component<P> & Readonly<NativeMethods>) | null> {
  return c as NativeRefType<P>;
}
`,
    };

    const ported = portSource('rnmapbox-component-type', files, PORT_TARGET.vueTsx);
    const refused = ported.entries.filter(entry => entry.status === 'refused');
    expect(refused).toEqual([]);
  });

  it('keeps React SyntheticEvent type references in non-react ports', () => {
    const files = {
      'index.ts': `
import { type SyntheticEvent } from 'react';

export type MapboxGLEvent<
  T extends string,
  P = { id: string },
  V = Element,
> = SyntheticEvent<V, { type: T; payload: P }>;
`,
    };

    const ported = portSource('rnmapbox-synthetic-event', files, PORT_TARGET.vueTsx);
    const refused = ported.entries.filter(entry => entry.status === 'refused');
    expect(refused).toEqual([]);
  });

  it('ports destructured useContext results in non-react targets', () => {
    const files = {
      'index.ts': `export { Consumer } from './Consumer';`,
      'MapContext.ts': `
import { createContext } from 'react';

export const MapContext = createContext<{ label: string }>({ label: 'init' });
`,
      'Consumer.tsx': `
import { useContext } from 'react';
import { Text } from 'react-native';
import { MapContext } from './MapContext';

export function Consumer() {
  const { label } = useContext(MapContext);
  return <Text>{label}</Text>;
}
`,
    };

    const ported = portSource('rnmapbox-usecontext-destructured', files, PORT_TARGET.vueTsx);
    const refused = ported.entries.filter(entry => entry.status === 'refused');
    expect(refused).toEqual([]);
    const out = readFileSync(join(ported.outDir, 'Consumer.tsx'), 'utf8');
    expect(out).toContain('label');
  });
});
