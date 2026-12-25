import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { portPackage } from '../port-package';
import { PORT_TARGET } from '../targets';

const require = createRequire(import.meta.url);
const upstream = join(
  dirnameOf(require.resolve('react-native-gesture-handler/package.json')),
  'src',
);
const out = join(
  process.cwd(),
  'packages/react-migrator/.ports/rules/solid-ref-callback-oracle',
);
portPackage(upstream, out, PORT_TARGET.solid);

function dirnameOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

it.each(['ios', 'android'] as const)(
  'types the upstream button and pressable refs on %s',
  platform => {
    const diagnostics = typecheckPort(out, PORT_TARGET.solid, undefined, {
      platform,
    });
    expect(
      diagnostics.filter(
        error =>
          error.includes('GestureHandlerButton') ||
          error.includes('PressableProps'),
      ),
    ).toEqual([]);
    expect(
      diagnostics.filter(error => error.includes('DrawerLayoutAndroid')),
    ).toEqual([]);
  },
  300_000,
);

it.each(['ios', 'android'] as const)(
  'preserves the optional animated callback guard on %s',
  platform => {
    const diagnostics = typecheckPort(out, PORT_TARGET.solid, undefined, {
      platform,
    });
    expect(
      diagnostics.filter(error => error.includes('useGestureCallbacks')),
    ).toEqual([]);
  },
  300_000,
);

it('keeps internal ref objects while projecting cross-file wrapper props', () => {
  const port = portSource(
    'solid-cross-file-prop-ref',
    {
      'types.ts': `
import type { Ref, RefObject } from 'react';
export type WrapperProps<T> = { ref?: Ref<T> };
export type InternalBox<T> = RefObject<T | null>;
export function readBox<T>(box: InternalBox<T>): T | null { return box.current; }
`,
      'index.tsx': `
import { View } from 'react-native';
import type { ViewProps } from 'react-native';
import type { WrapperProps } from './types';
export interface ButtonProps extends ViewProps {
  ref?: React.Ref<React.ComponentRef<typeof View>>;
}
export interface CombinedProps extends ButtonProps, WrapperProps<React.ComponentRef<typeof View>> {}
export { readBox } from './types';
`,
    },
    PORT_TARGET.solid,
  );
  for (const platform of ['ios', 'android'] as const) {
    expect(
      typecheckPort(port.outDir, PORT_TARGET.solid, {}, { platform }),
    ).toEqual([]);
  }
  const types = readFileSync(join(port.outDir, 'types.ts'), 'utf8');
  expect(types).toContain('box.current');
});

it('projects only the props ref field to Solid ref semantics', () => {
  const port = portSource(
    'solid-prop-ref-scope',
    {
      'index.tsx': `
import { View } from 'react-native';
import type { ViewProps } from 'react-native';
export interface HolderProps extends ViewProps {
  ref?: React.Ref<React.ComponentRef<typeof View>>;
  otherRef?: React.Ref<number>;
}
export const acceptNullOtherRef: HolderProps['otherRef'] = null;
`,
    },
    PORT_TARGET.solid,
  );
  expect(
    typecheckPort(port.outDir, PORT_TARGET.solid, undefined, {
      platform: 'ios',
    }),
  ).toEqual([]);
  const emitted = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(emitted).toContain('import("solid-js").Ref');
});
