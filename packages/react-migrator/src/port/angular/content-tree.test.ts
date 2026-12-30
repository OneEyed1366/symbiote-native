import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('angular content-tree fragments, comments, and conditional slots', () => {
  it('projects a fragment whose sole child is the children slot', () => {
    const source = [
      "import type { ReactNode } from 'react';",
      'export function Background({ children }: { children?: ReactNode }) {',
      '  return <>{children}</>;',
      '}',
    ].join('\n');

    const port = portSource(
      'angular-fragment-slot',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Background')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('<ng-content />');
  });

  it('still refuses an empty fragment', () => {
    const source = ['export function Empty() {', '  return <></>;', '}'].join(
      '\n',
    );

    const port = portSource(
      'angular-empty-fragment',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Empty')).toBe(
      'a fragment that draws no element of its own',
    );
  });

  it('ignores JSX comments alongside elements and projected children', () => {
    const source = [
      "import type { ReactNode } from 'react';",
      "import { View } from 'react-native';",
      'export function Annotated({ children }: { children?: ReactNode }) {',
      '  return (',
      '    <View>',
      '      {/* outer comment */}',
      '      <View>',
      '        {/* inner comment */}',
      '        {children}',
      '      </View>',
      '    </View>',
      '  );',
      '}',
    ].join('\n');

    const port = portSource(
      'angular-jsx-comments',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Annotated')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('<ng-content />');
  });

  it('renders a root conditional children slot via ngTemplateOutlet', () => {
    const source = [
      "import type { ReactNode } from 'react';",
      "import { View } from 'react-native';",
      'export function Gate({ visible, children }: { visible: boolean; children?: ReactNode }) {',
      '  return <View>{visible && children}</View>;',
      '}',
    ].join('\n');

    const port = portSource(
      'angular-conditional-slot-root',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Gate')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('ngTemplateOutlet');
  });

  it('renders a conditional root context provider wrapping children', () => {
    const contextSource = [
      "import { createContext } from 'react';",
      'export const SourceContext = createContext<string | undefined>(undefined);',
    ].join('\n');
    const source = [
      "import type { ReactNode } from 'react';",
      "import { SourceContext } from './context';",
      'export function Source({ ready, id, children }: { ready: boolean; id: string; children?: ReactNode }) {',
      '  if (!ready) return null;',
      '  return <SourceContext.Provider value={id}>{children}</SourceContext.Provider>;',
      '}',
    ].join('\n');

    const port = portSource(
      'angular-conditional-root-provider',
      { 'context.ts': contextSource, 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Source')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('SourceContext');
  });
});
