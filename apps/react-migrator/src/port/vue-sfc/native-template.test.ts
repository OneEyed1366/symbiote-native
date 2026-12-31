import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { portSource, statusOf } from '../rules-harness';

it('binds the registered native view name in a template', () => {
  const ported = portSource('native-template-is', {
    'BoxNativeComponent.ts': `
      import type { ViewProps } from 'react-native';
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      export default codegenNativeComponent<ViewProps>('RNTBox');
    `,
    'index.tsx': `
      import BoxView from './BoxNativeComponent';
      export function Box({ testID, children }: { testID: string; children: React.ReactNode }) {
        return <BoxView testID={testID}>{children}</BoxView>;
      }
    `,
  });

  expect(statusOf(ported, 'Box')).toBe('ported');
  const template = readFileSync(join(ported.outDir, 'Box.vue'), 'utf8');
  expect(template).toMatch(
    /const (\w+) = ['"]RNTBox['"][\s\S]*<component :is="\1" :testID="testID">/,
  );
  expect(template).toContain('<slot />');
});
