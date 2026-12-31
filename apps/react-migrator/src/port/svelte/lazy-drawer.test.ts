import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('keeps required drawer props when the native class is loaded lazily', () => {
  const ported = portSource(
    'svelte-lazy-drawer-props',
    {
      'index.ts': "export { LazyDrawer } from './LazyDrawer';",
      'LazyDrawer.tsx': `
        import * as React from 'react';
        import type { PropsWithChildren } from 'react';
        import type {
          DrawerLayoutAndroid as RNDrawerLayoutAndroid,
          DrawerLayoutAndroidProps as RNDrawerLayoutAndroidProps,
        } from 'react-native';
        let DrawerLayoutAndroidImpl: typeof RNDrawerLayoutAndroid | undefined;
        export const LazyDrawer = (
          props: PropsWithChildren<RNDrawerLayoutAndroidProps> & {
            ref?: React.Ref<React.ComponentRef<typeof RNDrawerLayoutAndroid> | null>;
          }
        ) => {
          if (!DrawerLayoutAndroidImpl) {
            const { DrawerLayoutAndroid } = require('react-native') as {
              DrawerLayoutAndroid: typeof RNDrawerLayoutAndroid;
            };
            DrawerLayoutAndroidImpl = DrawerLayoutAndroid;
          }
          return <DrawerLayoutAndroidImpl {...props} />;
        };
      `,
    },
    PORT_TARGET.svelte,
  );
  const code = readFileSync(join(ported.outDir, 'LazyDrawer.svelte'), 'utf8');

  expect(code).toContain("require('react-native')");
  expect(code).toContain('<DrawerLayout {...props}>');
  expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
});
