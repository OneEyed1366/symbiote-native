// A prop handed to a hook of the package, which Angular reads once as `setup` runs
import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const SHARED = [
  "import { useMemo, useState } from 'react';",
  "export const defaultAllowed = ['a'];",
  'export const useGate = ({ allowed, tag }: { allowed: string[]; tag?: string }) => {',
  "  const [open, setOpen] = useState(tag === 'x');",
  '  const count = useMemo(() => allowed.length, [allowed]);',
  '  return { count, open, setOpen };',
  '};',
].join('\n');

const SOURCE = [
  "import { forwardRef } from 'react';",
  "import { View } from 'react-native';",
  "import { defaultAllowed, useGate } from './shared';",
  'type IGateProps = { allowed?: string[]; tag?: string };',
  'export const Gate = forwardRef<unknown, IGateProps>(({ allowed = defaultAllowed, tag }, ref) => {',
  '  const { count } = useGate({ allowed, tag });',
  '  return <View ref={ref} testID={String(count)} />;',
  '});',
].join('\n');

const ported = portSource(
  'angular-hook-argument',
  { 'index.tsx': SOURCE, 'shared.ts': SHARED },
  PORT_TARGET.angular,
);

describe('a prop passed to a hook of the package, in an angular port', () => {
  it('is ported, the hook taking what the prop held as the component began', () => {
    expect(statusOf(ported, 'Gate')).toBe('ported');
  });

  it('passes tsc', () => {
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
