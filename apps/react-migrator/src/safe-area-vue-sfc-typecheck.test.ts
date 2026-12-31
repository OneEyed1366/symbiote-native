// The GENERATED Vue ports of upstream safe-area compile against the adapter's own types
import { mkdirSync, writeFileSync } from 'node:fs';
import './slow-compile.fixture';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { buildAngularPort } from './angular/aot-build';
import { moduleFiles, typecheckPort } from './oracle/typecheck';
import { PORT_TARGET, portPackage } from './port/port-package';
import type { IPortTarget } from './port/port-package';

const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));
const UPSTREAM_SRC = join(
  PACKAGE_DIR,
  'node_modules/react-native-safe-area-context/src',
);
const ORACLE_DIR = join(
  PACKAGE_DIR,
  '.ports/oracle/safe-area-context-typecheck',
);

function portTo(target: IPortTarget): string {
  const outDir = join(ORACLE_DIR, target);
  portPackage(UPSTREAM_SRC, outDir, target);
  return outDir;
}

const TARGETS = Object.values(PORT_TARGET);

// Safe-area forwards its ref through a rest spread, so a `ref` read off the props has its own case
const FORWARDING = [
  "import * as React from 'react';",
  "import { Text, View } from 'react-native';",
  'export const Box = React.forwardRef<View, { label: string }>(({ label }, ref) => (',
  '  <View ref={ref}>',
  '    <Text>{label}</Text>',
  '  </View>',
  '));',
].join('\n');

describe('a ref forwarded with no rest spread, as TypeScript', () => {
  it('compiles in the solid port', () => {
    const source = join(ORACLE_DIR, 'forwarding/in');
    const outDir = join(ORACLE_DIR, 'forwarding/solid');
    mkdirSync(source, { recursive: true });
    writeFileSync(join(source, 'index.tsx'), FORWARDING);
    portPackage(source, outDir, PORT_TARGET.solid);

    expect(typecheckPort(outDir, PORT_TARGET.solid).join('\n')).toBe('');
  });
});

describe.each(TARGETS)(
  'the generated %s safe-area port as TypeScript',
  target => {
    it('compiles with no error against the adapter', () => {
      const outDir = portTo(target);

      // Joined, so a failure prints each message
      expect(typecheckPort(outDir, target).join('\n')).toBe('');
    });

    it('names no react-native module outside its codegen specs', () => {
      const outDir = portTo(target);

      const offenders = moduleFiles(outDir).filter(file =>
        ts
          .preProcessFile(ts.sys.readFile(file) ?? '')
          .importedFiles.some(each => each.fileName.startsWith('react-native')),
      );

      expect(offenders.map(file => relative(outDir, file))).toEqual([]);
    });
  },
);

// `ts.createProgram` reads no template, so Angular's classes also take the build an app runs
describe('the generated angular safe-area port as an app builds it', () => {
  it('passes ngc with strict templates', () => {
    const outDir = portTo(PORT_TARGET.angular);

    expect(() =>
      buildAngularPort(outDir, ['index.ts'], `${outDir}-aot`),
    ).not.toThrow();
  });

  // Without this the case above would also pass on a build that never opens a template
  it('rejects a misspelled name in a template of this very port', () => {
    const outDir = portTo(PORT_TARGET.angular);
    const view = join(outDir, 'SafeAreaView.ts');
    writeFileSync(
      view,
      (ts.sys.readFile(view) ?? '').replace(
        'scope.nativeProps()',
        'scope.nativeProp()',
      ),
    );

    expect(() =>
      buildAngularPort(outDir, ['index.ts'], `${outDir}-aot`),
    ).toThrow('nativeProp');
  });
});
