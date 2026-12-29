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

const NITRO_STUB = {
  'react-native-nitro-modules': [
    join(
      import.meta.dirname,
      '../../.ports/wave2/nitro-modules/package/src/index.ts',
    ),
  ],
};

it.each(Object.values(PORT_TARGET))(
  'lowers Nitro getHostComponent and resolves HostComponent<infer P> in %s',
  target => {
    const port = portSource(`nitro-host-${target}`, files, target, {
      entryFile: 'index.tsx',
    });
    expect(port.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(
      typecheckPort(port.outDir, target, NITRO_STUB, { entry: port.entryOut }),
    ).toEqual([]);
  },
);
