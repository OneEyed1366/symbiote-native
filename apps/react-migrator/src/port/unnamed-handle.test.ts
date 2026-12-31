// As a web view declares `forwardRef<unknown, Props>` and still hands out methods
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import { forwardRef, useImperativeHandle } from 'react';",
    "import { View } from 'react-native';",
    'type IProps = { onReload: () => void };',
    'export const Frame = forwardRef<unknown, IProps>(({ onReload }, ref) => {',
    '  useImperativeHandle(ref, () => ({ reload: () => onReload() }), [onReload]);',
    '  return <View />;',
    '});',
  ].join('\n'),
};

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
])('a handle declared as `unknown`, in %s', target => {
  it('keeps the type its methods give it', () => {
    const ported = portSource(`unnamed-handle/${target}`, FILES, target);

    expect(statusOf(ported, 'Frame')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
