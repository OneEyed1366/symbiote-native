import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('resolves a local hook imported through a Reanimated barrel in Angular', () => {
  const port = portSource(
    'angular-hook-barrel',
    {
      'bridge.ts': `export { useDerivedValue, useHandler as useEvents } from 'react-native-reanimated';`,
      'index.ts': `
        import { useDerivedValue, useEvents } from './bridge';
        export function useHeight() {
          const height = useDerivedValue(() => 42);
          const handlers = useEvents({});
          return { height, handlers };
        }
      `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'useHeight')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});

it('preserves the external hook export when an Angular wrapper shares its name', () => {
  const port = portSource(
    'angular-external-hook-alias',
    {
      'index.ts': `
        import { useDerivedValue as useExternalValue } from 'react-native-reanimated';
        export function useDerivedValue() {
          return useExternalValue(() => 42);
        }
      `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'useDerivedValue')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
