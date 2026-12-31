import { parse } from '@babel/parser';
import { expect, it } from 'vitest';
import { traverse } from '../../source-graph';
import { restoreGuardedHookSnapshots } from './guarded-hook-scope';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('restores a signal snapshot through local const aliases', () => {
  const ast = parse(
    `
    function useGesture(config: Signal<{ disabled: boolean }>) {
      const _registration = !_config.disabled ? register() : undefined;
      return computed(() => {
        const _config4 = config();
        const handler = getHandler();
        const _config = _config4;
        return { handler, registration: _registration, value: _config4.disabled };
      });
    }
  `,
    { sourceType: 'module', plugins: ['typescript'] },
  );
  traverse(ast, {
    Program(program) {
      restoreGuardedHookSnapshots(program);
      program.stop();
    },
  });
  const fn = ast.program.body[0];
  expect(fn.type).toBe('FunctionDeclaration');
  if (fn.type !== 'FunctionDeclaration') throw new Error('Expected function');
  const [snapshot, registration, returned] = fn.body.body;
  expect(snapshot).toMatchObject({
    type: 'VariableDeclaration',
    declarations: [
      {
        id: { name: '_config' },
        init: { callee: { name: 'config' }, arguments: [] },
      },
    ],
  });
  expect(registration).toMatchObject({
    declarations: [{ id: { name: '_registration' } }],
  });
  expect(returned).toMatchObject({ type: 'ReturnStatement' });
  expect(JSON.stringify(returned)).not.toContain('"name":"_config"');
});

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
