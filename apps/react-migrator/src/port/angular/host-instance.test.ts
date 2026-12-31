import { expect, it } from 'vitest';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('still emits sibling components when a forwarded ref targets a component prop', () => {
  const port = portSource(
    'angular-nested-component-ref',
    {
      'index.tsx': `
        export { Sibling } from './Sibling';
        import React, { forwardRef } from 'react';
        import { View } from 'react-native';
        type Props = { ScrollViewComponent: typeof View; children: React.ReactNode };
        export const Container = forwardRef<View, Props>(function Container({ ScrollViewComponent, children }, ref) {
          return <View><ScrollViewComponent ref={ref}>{children}</ScrollViewComponent></View>;
        });
      `,
      'Sibling.tsx': `
        import { View } from 'react-native';
        export function Sibling() { return <View />; }
      `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Container')).toBe('ported');
  expect(statusOf(port, 'Sibling')).toBe('ported');
});
