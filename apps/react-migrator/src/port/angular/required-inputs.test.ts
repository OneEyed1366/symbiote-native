import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Component, signal } from '@angular/core';
import {
  NgtscProgram,
  createCompilerHost,
  readConfiguration,
} from '@angular/compiler-cli';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  SYMBIOTE_ELEMENTS,
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const forwardRefChildFiles = {
  'Child.tsx': `
    import React, { forwardRef } from 'react';
    import { View } from 'react-native';
    import type { ViewProps } from 'react-native';

    type ChildProps = {
      tagName: string;
      bottomPadding: number;
      inverted?: boolean;
    } & ViewProps;

    const Child = forwardRef<View, ChildProps>(
      ({ tagName, bottomPadding, inverted, ...rest }, ref) => (
        <View
          ref={ref}
          {...rest}
          accessibilityLabel={tagName + ':' + String(bottomPadding) + ':' + String(Boolean(inverted))}
        />
      ),
    );

    export default Child;
  `,
};

it('projects explicit required props of a default-exported forwardRef child under strict AOT (root and nested) and delivers live updates', async () => {
  const files = {
    ...forwardRefChildFiles,
    'RootParent.tsx': `
      import React from 'react';
      import type { ViewProps } from 'react-native';
      import Child from './Child';

      export interface RootParentProps extends ViewProps {
        label?: string;
        padding?: number;
      }

      export function RootParent({ label = 'root', padding = 0, ...rest }: RootParentProps) {
        return <Child {...rest} tagName={label} bottomPadding={padding} />;
      }
    `,
    'NestedParent.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import type { ViewProps } from 'react-native';
      import Child from './Child';

      export interface NestedParentProps extends ViewProps {
        label?: string;
        padding?: number;
      }

      export function NestedParent({ label = 'nested', padding = 0, ...rest }: NestedParentProps) {
        return (
          <>
            <Child {...rest} tagName={label} bottomPadding={padding} inverted />
            <View testID="sibling" />
          </>
        );
      }
    `,
    'index.ts': `
      export { RootParent } from './RootParent';
      export { NestedParent } from './NestedParent';
    `,
  };

  const port = portSource(
    'angular-required-inputs-spread',
    files,
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Child')).toBe('ported');
  expect(statusOf(port, 'RootParent')).toBe('ported');
  expect(statusOf(port, 'NestedParent')).toBe('ported');

  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], dir);
  const { RootParent, NestedParent } = await import(
    /* @vite-ignore */ `${dir}/index.js`
  );

  const padding = signal(12);
  @Component({
    selector: 'required-inputs-app',
    imports: [RootParent, NestedParent, SYMBIOTE_ELEMENTS],
    template:
      '<RootParent testID="root-child" [label]="\'r\'" [padding]="padding()" /><NestedParent testID="nested-child" [label]="\'n\'" [padding]="padding()" />',
  })
  class App {
    readonly padding = padding;
  }
  registerComposedComponent('required-inputs-app');
  const live = createLiveTree(installRecordingFabric());
  const root = 90_981;
  mount(root, App);
  try {
    const readLabels = () =>
      live
        .findAllLive(live.appRoot(), node =>
          Boolean(node.props.accessibilityLabel),
        )
        .map(node => node.props.accessibilityLabel);
    expect(readLabels()).toEqual(['r:12:false', 'n:12:true']);
    padding.set(40);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(readLabels()).toEqual(['r:40:false', 'n:40:true']);
  } finally {
    unmount(root);
  }
});

it('projects explicit required props on a direct child without spread under strict AOT', async () => {
  const files = {
    ...forwardRefChildFiles,
    'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import Child from './Child';

      export function Wrapper(props: { label: string; padding: number }) {
        return (
          <View>
            <Child tagName={props.label} bottomPadding={props.padding} />
          </View>
        );
      }
    `,
  };

  const port = portSource(
    'angular-required-inputs-direct',
    files,
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Wrapper')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], dir);
  const { Wrapper } = await import(/* @vite-ignore */ `${dir}/index.js`);

  @Component({
    selector: 'required-direct-app',
    imports: [Wrapper, SYMBIOTE_ELEMENTS],
    template: '<Wrapper [label]="\'direct\'" [padding]="24" />',
  })
  class App {}
  registerComposedComponent('required-direct-app');
  const live = createLiveTree(installRecordingFabric());
  const root = 90_982;
  mount(root, App);
  try {
    const labels = live
      .findAllLive(live.appRoot(), node =>
        Boolean(node.props.accessibilityLabel),
      )
      .map(node => node.props.accessibilityLabel);
    expect(labels).toEqual(['direct:24:false']);
  } finally {
    unmount(root);
  }
});

it('still rejects an omitted required direct input under strict AOT', () => {
  const files = {
    ...forwardRefChildFiles,
    'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import Child from './Child';

      export function MissingRequired(props: { label: string }) {
        return (
          <View>
            <Child tagName={props.label} />
          </View>
        );
      }
    `,
  };

  const port = portSource(
    'angular-required-inputs-missing',
    files,
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'MissingRequired')).toBe('ported');
  expect(() =>
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`),
  ).toThrow(
    /Required input 'bottomPadding' from component Child must be specified/,
  );
});

it('does not leak an owner required input onto a child that does not declare it', () => {
  const files = {
    ...forwardRefChildFiles,
    'index.tsx': `
      import React from 'react';
      import type { ViewProps } from 'react-native';
      import Child from './Child';

      export interface OwnerProps extends ViewProps {
        ownerOnly: string;
        padding: number;
      }

      export function Owner({ ownerOnly, padding, ...rest }: OwnerProps) {
        return <Child {...rest} tagName={ownerOnly} bottomPadding={padding} />;
      }
    `,
  };

  const port = portSource(
    'angular-required-inputs-no-leak',
    files,
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Owner')).toBe('ported');
  const emitted = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(emitted).toContain('[tagName]="scope.nativeProps().tagName"');
  expect(emitted).toContain(
    '[bottomPadding]="scope.nativeProps().bottomPadding"',
  );
  expect(emitted).not.toContain('[ownerOnly]=');
  buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
});

const ADAPTER_CONFIG = fileURLToPath(
  new URL(
    '../../../../../adapters/angular/tsconfig.angular.base.json',
    import.meta.url,
  ),
);

function strictNgDiagnostics(
  rootDir: string,
  entries: readonly string[],
): string[] {
  const config = readConfiguration(ADAPTER_CONFIG, {
    rootDir,
    strictTemplates: true,
    noEmit: true,
  });
  const host = createCompilerHost({ options: config.options });
  const program = new NgtscProgram(
    entries.map(entry => join(rootDir, entry)),
    config.options,
    host,
  );
  return [
    ...program.getTsSyntacticDiagnostics(),
    ...program.getTsSemanticDiagnostics(),
    ...program.getNgStructuralDiagnostics(),
    ...program.getNgSemanticDiagnostics(),
  ].map(
    diag =>
      `[${diag.code}] ${ts.flattenDiagnosticMessageText(diag.messageText, ' ')}`,
  );
}

it('omits optional explicit attrs when narrowing projected inputs to the target required inputs', () => {
  const files = {
    'Button.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import type { ViewProps } from 'react-native';

      export interface ButtonProps extends ViewProps {
        title: string;
        note?: string;
        onPress?: () => void;
      }

      export function ActionButton({ title, note, ...rest }: ButtonProps) {
        return <View {...rest} accessibilityLabel={title + ':' + (note ?? '')} />;
      }
    `,
    'OptionalOnly.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import type { ViewProps } from 'react-native';

      export interface OptionalProps extends ViewProps {
        label?: string;
        onPress?: () => void;
      }

      export default function OptionalOnly({ label, ...rest }: OptionalProps) {
        return <View {...rest} accessibilityLabel={label} />;
      }
    `,
    'reexport.ts': `export { default as OptionalOnly } from './OptionalOnly';`,
    'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import { ActionButton } from './Button';
      import { OptionalOnly } from './reexport';

      export function Host(props: { title: string; note?: string; onTap?: () => void }) {
        return (
          <View>
            <ActionButton title={props.title} note={props.note} onPress={props.onTap} />
            <OptionalOnly label={props.note} onPress={props.onTap} />
          </View>
        );
      }
    `,
  };

  const port = portSource(
    'angular-narrow-required-inputs',
    files,
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Host')).toBe('ported');
  const emitted = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(emitted).toMatch(/\[title\]="scope\.drawn\d+Props\(\)\.title"/);
  expect(emitted).not.toContain('[note]=');
  expect(emitted).not.toContain('[onPress]=');
  expect(emitted).not.toContain('[label]=');
  expect(strictNgDiagnostics(port.outDir, ['index.ts'])).toEqual([]);
});

it('excludes symbioteHostProps when a component selector collides with a native view tag in its template', () => {
  const files = {
    'specs/OverKeyboardViewNativeComponent.ts': `
      import type { ViewProps } from 'react-native';
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      export interface NativeProps extends ViewProps {
        visible?: boolean;
      }
      export default codegenNativeComponent<NativeProps>('OverKeyboardView');
    `,
    'OverKeyboardView.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import RCTOverKeyboardView from './specs/OverKeyboardViewNativeComponent';

      export interface OverKeyboardViewProps {
        visible: boolean;
        children?: React.ReactNode;
      }

      export default function OverKeyboardView({ visible, children }: OverKeyboardViewProps) {
        return (
          <RCTOverKeyboardView visible={visible}>
            <View>{visible && children}</View>
          </RCTOverKeyboardView>
        );
      }
    `,
    'GoodApp.tsx': `
      import React from 'react';
      import OverKeyboardView from './OverKeyboardView';
      export function GoodApp() {
        return <OverKeyboardView visible />;
      }
    `,
    'BadApp.tsx': `
      import React from 'react';
      import OverKeyboardView from './OverKeyboardView';
      export function BadApp() {
        return <OverKeyboardView />;
      }
    `,
    'index.ts': `
      export { default as OverKeyboardView } from './OverKeyboardView';
      export { GoodApp } from './GoodApp';
      export { BadApp } from './BadApp';
    `,
  };

  const port = portSource(
    'angular-self-selector-collision',
    files,
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'OverKeyboardView')).toBe('ported');
  const emitted = readFileSync(
    join(port.outDir, 'OverKeyboardView.ts'),
    'utf8',
  );
  expect(emitted).toContain(
    "selector: 'OverKeyboardView:not([symbioteHostProps])'",
  );
  expect(strictNgDiagnostics(port.outDir, ['GoodApp.ts'])).toEqual([]);
  const badDiags = strictNgDiagnostics(port.outDir, ['BadApp.ts']);
  expect(
    badDiags.some(d => d.includes('TS-998008') || d.includes('-998008')),
  ).toBe(true);
});
