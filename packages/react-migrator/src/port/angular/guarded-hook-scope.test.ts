import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('keeps guarded registration config in scope after hoisting', () => {
  const port = portSource(
    'angular-guarded-config',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import { useGesture } from './gesture';
      export function Wrapper({ config }: { config: { disabled: boolean; value: number } }) {
        const result = useGesture(config);
        return <View testID={String(result.value)} />;
      }
    `,
      'gesture.ts': `
      function useRegistration(value: number) { return value; }
      export function useGesture(config: { disabled: boolean; value: number }) {
        let handler;
        if (!config.disabled) {
          const value = config.value;
          handler = useRegistration(value);
        }
        if (config.disabled) return { handler, value: config.value };
        return { handler, value: config.value };
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'useGesture')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
