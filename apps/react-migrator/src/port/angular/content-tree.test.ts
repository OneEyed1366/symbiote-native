import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('angular content-tree fragments, comments, and conditional slots', () => {
  it('projects children from a locally created source factory', () => {
    const port = portSource(
      'angular-source-factory-children',
      {
        'index.tsx': `
        import React from 'react';
        declare const Source: React.ComponentType<{ id: string; children?: React.ReactNode }>;
        function createSource(type: string, displayName: string) {
          return (props: { id: string; children?: React.ReactNode }) => <Source id={props.id}>{props.children}</Source>;
        }
        export const VectorSource = createSource('vector', 'VectorSource');
      `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createSource')).toBe('ported');
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('class VectorSource');
    expect(output).toContain('[type]="type"');
    expect(output).toContain('[displayName]="displayName"');
    expect(output).toContain('[ngComponentOutletContent]="projectedNodes"');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  });
  it('lowers local headless factory calls to components', () => {
    const port = portSource(
      'angular-local-headless-factory',
      {
        'index.tsx': `
        import { useEffect } from 'react';
        declare function record(name: string): void;
        function createLayer(name: string) {
          return (props: { visible: boolean }) => {
            useEffect(() => { if (props.visible) record(name); }, [props.visible]);
            return null;
          };
        }
        export const Roads = createLayer('roads');
      `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createLayer')).toBe('ported');
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('class Roads');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  });
  it('preserves captured commands in a forwarded component factory', () => {
    const port = portSource(
      'angular-factory-command-capture',
      {
        'index.tsx': `
        import React, { forwardRef, useRef, useImperativeHandle } from 'react';
        export function createMap(ViewComponent: React.ComponentType<any>, Commands: { zoom: (view: unknown) => void }) {
          return forwardRef((props: { title: string }, ref) => {
            const native = useRef(null);
            useImperativeHandle(ref, () => ({ zoom: () => Commands.zoom(native.current) }));
            return <ViewComponent {...props} ref={native} />;
          });
        }
      `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createMap')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  });
  it('ports a headless factory that captures a value for its effect', () => {
    const port = portSource(
      'angular-headless-factory-capture',
      {
        'index.tsx': `
        import { memo, useEffect } from 'react';
        function createLayer(name: string) {
          const Layer = memo((props: { value: string }) => {
            useEffect(() => { record(name, props.value); }, [props.value]);
            return null;
          });
          return Layer;
        }
        declare function record(name: string, value: string): void;
        export const Layer = createLayer('roads');
      `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createLayer')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  });
  it('lowers imported headless factories with an imperative handle', () => {
    const port = portSource(
      'angular-imported-headless-factory',
      {
        'index.ts': `import { createLayer } from './factory';
        export const FillLayer = createLayer('fill', 'FillLayer');`,
        'factory.tsx': `import { forwardRef, useImperativeHandle, useState } from 'react';
        type Props = { value: string };
        type Handle = { setValue(value: string): void };
        export function createLayer(type: string, displayName: string) {
          const Layer = forwardRef<Handle, Props>((props, ref) => {
            const [value, setValue] = useState(props.value);
            useImperativeHandle(ref, () => ({ setValue: next => setValue(next) }));
            return null;
          });
          Layer.displayName = displayName;
          return Layer;
        }`,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createLayer')).toBe('ported');
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('class FillLayer');
    expect(output).toContain('[type]="type"');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  });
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
