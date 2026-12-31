import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const REAL_LEGACY_WRAPPER = resolve(
  __dirname,
  '../../../node_modules/react-native-gesture-handler/src/handlers/createNativeWrapper.tsx',
);

const NATIVE_VIEW_GESTURE_HANDLER = `
  import React from 'react';
  export interface NativeViewGestureHandlerProps {
    enabled?: boolean;
    hitSlop?: number;
    testID?: string;
    shouldActivateOnStart?: boolean;
    disallowInterruption?: boolean;
    shouldCancelWhenOutside?: boolean;
  }
  export const nativeViewProps = [
    'enabled',
    'hitSlop',
    'testID',
    'shouldActivateOnStart',
    'disallowInterruption',
    'shouldCancelWhenOutside',
  ] as const;
  export function NativeViewGestureHandler(
    props: NativeViewGestureHandlerProps & { children?: React.ReactNode; ref?: React.Ref<unknown> },
  ) {
    return <>{props.children}</>;
  }
`;

const REAL_BUTTON_FILES: Record<string, string> = {
  'NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
  'createNativeWrapper.tsx': readFileSync(REAL_LEGACY_WRAPPER, 'utf8'),
  'base.tsx': `
    import React from 'react';
    import { View } from 'react-native';
    export interface LegacyRawButtonProps {
      label: string;
      hint?: string;
    }
    export function BaseButton(
      props: LegacyRawButtonProps & { needsOffscreenAlphaCompositing?: boolean },
    ) {
      return <View testID={props.label} />;
    }
  `,
  'buttons.tsx': `
    import * as React from 'react';
    import type { HostComponent } from 'react-native';
    import createNativeWrapper from './createNativeWrapper';
    import { BaseButton, type LegacyRawButtonProps } from './base';

    type LegacyRawButtonInnerProps = LegacyRawButtonProps & {
      needsOffscreenAlphaCompositing?: boolean;
    };

    const LegacyRawButtonInner = createNativeWrapper<LegacyRawButtonInnerProps>(
      BaseButton as unknown as HostComponent<LegacyRawButtonInnerProps>,
      { shouldCancelWhenOutside: false },
    );

    export const LegacyRawButton = (
      props: Omit<
        React.ComponentProps<typeof LegacyRawButtonInner>,
        'needsOffscreenAlphaCompositing'
      >,
    ) => <LegacyRawButtonInner {...props} needsOffscreenAlphaCompositing />;
  `,
  'index.ts': `
    export { LegacyRawButton } from './buttons';
  `,
};

describe('Angular ComponentProps<typeof FactoryWrapper>', () => {
  it('rewrites ComponentProps on a lowered generic factory wrapper and passes strict AOT with required/optional props', () => {
    const port = portSource(
      'factory-component-props-real',
      REAL_BUTTON_FILES,
      PORT_TARGET.angular,
    );
    const code = readFileSync(join(port.outDir, 'buttons.ts'), 'utf8');
    expect(code).not.toContain('ComponentProps<typeof LegacyRawButtonInner>');
    expect(code).toContain(
      'NonNullable<createNativeWrapper<LegacyRawButtonInnerProps>["inputs"]>',
    );

    writeFileSync(
      join(port.outDir, 'consumer-ok.ts'),
      `import { Component } from '@angular/core';
import { LegacyRawButton } from './buttons';
@Component({
  selector: 'ConsumerOk',
  standalone: true,
  imports: [LegacyRawButton],
  template: '<LegacyRawButton label="Go" [enabled]="true" hint="Tap" />',
})
export class ConsumerOk {}
`,
    );
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['buttons.ts', 'consumer-ok.ts'], aotDir);

    writeFileSync(
      join(port.outDir, 'consumer-missing-required.ts'),
      `import { Component } from '@angular/core';
import { LegacyRawButton } from './buttons';
@Component({
  selector: 'ConsumerMissing',
  standalone: true,
  imports: [LegacyRawButton],
  template: '<LegacyRawButton [enabled]="true" />',
})
export class ConsumerMissing {}
`,
    );
    expect(() =>
      buildAngularPort(
        port.outDir,
        ['buttons.ts', 'consumer-missing-required.ts'],
        `${port.outDir}-aot-missing`,
      ),
    ).toThrow(/NG8008|label/);
  });

  it('leaves unrelated ComponentProps and untyped generic factory calls untouched', () => {
    const files: Record<string, string> = {
      'make-wrap.tsx': `
        import React from 'react';
        export function makeWrap<P>(Comp: React.ComponentType<P>) {
          return (props: P & { extra?: boolean }) => <Comp {...props} />;
        }
      `,
      'plain.tsx': `
        import React from 'react';
        import { View } from 'react-native';
        export const Plain = (props: { title: string }) => <View testID={props.title} />;
      `,
      'cases.tsx': `
        import * as React from 'react';
        import { View } from 'react-native';
        import { makeWrap } from './make-wrap';
        import { Plain } from './plain';
        const Untyped = makeWrap(Plain);
        export const Use = (props: {
          a: React.ComponentProps<typeof Plain>;
          b: React.ComponentProps<typeof Untyped>;
        }) => <View testID={props.a.title} />;
      `,
      'index.ts': `
        export * from './cases';
      `,
    };
    const port = portSource(
      'factory-component-props-negative',
      files,
      PORT_TARGET.angular,
    );
    const code = readFileSync(join(port.outDir, 'cases.ts'), 'utf8');
    expect(code).toContain('React.ComponentProps<typeof Plain>');
    expect(code).toContain('React.ComponentProps<typeof Untyped>');
  });

  it('checks React provenance: ignores Foreign.ComponentProps and local ComponentProps, rewrites React aliases', () => {
    const files: Record<string, string> = {
      'NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
      'createNativeWrapper.tsx': readFileSync(REAL_LEGACY_WRAPPER, 'utf8'),
      'foreign.ts': `
        export type ComponentProps<T> = { foreign: T };
      `,
      'base.tsx': `
        import React from 'react';
        import { View } from 'react-native';
        export interface InnerProps { label: string }
        export const Base = (props: InnerProps) => <View testID={props.label} />;
      `,
      'provenance.tsx': `
        import type * as R from 'react';
        import type { ComponentProps as CP } from 'react';
        import * as Foreign from './foreign';
        import type { HostComponent } from 'react-native';
        import createNativeWrapper from './createNativeWrapper';
        import { Base, type InnerProps } from './base';

        type ComponentProps<T> = { local: T };
        const Wrapped = createNativeWrapper<InnerProps>(
          Base as unknown as HostComponent<InnerProps>,
          {},
        );

        export const UseForeign = (props: {
          a: Foreign.ComponentProps<typeof Wrapped>;
          b: ComponentProps<typeof Wrapped>;
          label: string;
        }) => <Wrapped label={props.label} />;

        export const UseAliasNs = (props: R.ComponentProps<typeof Wrapped>) => (
          <Wrapped {...props} />
        );

        export const UseAliasNamed = (props: CP<typeof Wrapped>) => (
          <Wrapped {...props} />
        );
      `,
      'index.ts': `
        export { UseForeign, UseAliasNs, UseAliasNamed } from './provenance';
      `,
    };
    const port = portSource(
      'factory-component-props-provenance',
      files,
      PORT_TARGET.angular,
    );
    const code = readFileSync(join(port.outDir, 'provenance.ts'), 'utf8');
    expect(code).toContain('Foreign.ComponentProps<typeof Wrapped>');
    expect(code).toContain('ComponentProps<typeof Wrapped>');
    expect(code).not.toContain('R.ComponentProps<typeof Wrapped>');
    expect(code).not.toContain('CP<typeof Wrapped>');
    expect(code).toContain(
      'NonNullable<createNativeWrapper<InnerProps>["inputs"]>',
    );
  });
});
