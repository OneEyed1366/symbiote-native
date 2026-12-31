import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const files = {
  'specs/SampleView.nitro.ts': `
    import type { HybridViewProps } from 'react-native-nitro-modules';
    export interface SampleViewProps extends HybridViewProps {
      label?: string;
      mode?: 'fit' | 'fill';
    }
  `,
  'NativeSampleView.tsx': `
    import { getHostComponent, type HybridViewMethods } from 'react-native-nitro-modules';
    import type { SampleViewProps } from './specs/SampleView.nitro';
    export const NativeSampleView = getHostComponent<SampleViewProps, HybridViewMethods>(
      'SampleView',
      () => ({
        uiViewClassName: 'SampleView',
        bubblingEventTypes: {},
        directEventTypes: {},
        validAttributes: { label: true, mode: true },
      }),
    );
  `,
  'index.tsx': `
    import React from 'react';
    import type { HostComponent } from 'react-native';
    import { NativeSampleView } from './NativeSampleView';

    type ReactProps<T> = T extends HostComponent<infer P> ? P : never;
    type NativeProps = ReactProps<typeof NativeSampleView>;

    export interface SampleProps extends Omit<NativeProps, 'label'> {
      label: string | number;
    }

    export function Sample({ label, ...props }: SampleProps) {
      return <NativeSampleView label={String(label)} {...props} />;
    }
  `,
};

const nitroStub = `
  import type { HostComponent, ViewProps } from 'react-native';

  export interface HybridViewProps {}
  export interface HybridViewMethods {}
  type AttributeValue<T> = boolean | {
    diff?: (arg1: T, arg2: T) => boolean;
    process?: (arg1: T) => T;
  };
  export interface ViewConfig<Props> {
    uiViewClassName: string;
    supportsRawText?: boolean;
    bubblingEventTypes: Record<string, unknown>;
    directEventTypes: Record<string, unknown>;
    validAttributes: { [K in keyof Props]: AttributeValue<Props[K]> };
  }
  type WrapFunctions<Props> = {
    [K in keyof Props]: Props[K] extends Function | undefined ? { f: Props[K] } : Props[K];
  };
  export type ReactNativeView<Props extends HybridViewProps, Methods extends HybridViewMethods> =
    HostComponent<WrapFunctions<{ hybridRef?: (ref: Props & Methods) => void } & Props> & ViewProps>;
  export function getHostComponent<Props extends HybridViewProps, Methods extends HybridViewMethods>(
    name: string,
    getViewConfig: () => ViewConfig<Props>,
  ): ReactNativeView<Props, Methods>;
`;

it.each(Object.values(PORT_TARGET))(
  'lowers Nitro getHostComponent and resolves HostComponent<infer P> in %s',
  target => {
    const port = portSource(`nitro-host-${target}`, files, target, {
      entryFile: 'index.tsx',
    });
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    const stubDir = mkdtempSync(join(port.outDir, 'nitro-stub-'));
    try {
      const stubPath = join(stubDir, 'react-native-nitro-modules.d.ts');
      writeFileSync(stubPath, nitroStub);
      expect(
        typecheckPort(
          port.outDir,
          target,
          { 'react-native-nitro-modules': [stubPath] },
          {
            entry: port.entryOut,
          },
        ),
      ).toEqual([]);
    } finally {
      rmSync(stubDir, { recursive: true, force: true });
    }
  },
);
