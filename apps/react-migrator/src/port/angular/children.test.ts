import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

function portCheck(field: string) {
  const source = [
    "import { useEffect, type ReactNode } from 'react';",
    "import { View } from 'react-native';",
    'type Props = { children?: ReactNode; mode?: string };',
    'function check(props: Props) {',
    `  if (!props.${field}) throw new Error('missing prop');`,
    '}',
    'export function Frame(props: Props) {',
    '  const { children, mode } = props;',
    '  check(props);',
    '  useEffect(() => { check(props); }, []);',
    '  return <View testID={mode}>{children}</View>;',
    '}',
  ].join('\n');
  return portSource(
    `angular-check-${field}`,
    { 'index.tsx': source },
    PORT_TARGET.angular,
  );
}

it('projects children when a local check takes all props but reads only mode', () => {
  const port = portCheck('mode');
  expect(statusOf(port, 'Frame')).toBe('ported');
  buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(output).toContain('<ng-content');
});

it('keeps children out of an explicit rest copy passed to a helper', () => {
  const source = [
    "import { type ReactNode } from 'react';",
    "import { View } from 'react-native';",
    'type Props = { children?: ReactNode; mode?: string };',
    'function check(data: object) { return Object.keys(data).join(); }',
    'export function Frame({ children, ...rest }: Props) {',
    '  return <View testID={check({ ...rest })}>{children}</View>;',
    '}',
  ].join('\n');
  const port = portSource(
    'angular-check-rest',
    { 'index.tsx': source },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
});

it('refuses a check that reads projected children as data', () => {
  expect(statusOf(portCheck('children'), 'Frame')).toBe(
    'children used outside the content of the view',
  );
});

it('keeps destructured children out of rest passed to an imported helper when props keys are read', () => {
  const port = portSource(
    'angular-rest-helper-with-props-read',
    {
      'flags.ts':
        'export function readFlags(props: { mode?: string }) { return { mode: props.mode ?? "off" }; }',
      'index.tsx': [
        "import { type ReactNode } from 'react';",
        "import { View } from 'react-native';",
        "import { readFlags } from './flags';",
        'type Props = { children?: ReactNode; mode?: string; testID?: string };',
        'export function Frame(props: Props) {',
        '  const { children, ...rest } = props;',
        '  const flags = readFlags(rest);',
        '  const label = props.testID ?? flags.mode;',
        '  return <View {...rest} testID={label}>{children}</View>;',
        '}',
      ].join('\n'),
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  buildAngularPort(port.outDir, ['index.ts', 'flags.ts'], `${port.outDir}-aot`);
  const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(output).toContain('<ng-content');
  const callMatch = output.match(/readFlags\([^)]*\)/);
  expect(callMatch?.[0]).toBeDefined();
  expect(callMatch?.[0]).not.toContain('children');
});

it('refuses passing whole props to an imported helper even when children is destructured', () => {
  const port = portSource(
    'angular-whole-props-imported-helper',
    {
      'flags.ts':
        'export function readFlags(props: { mode?: string }) { return props.mode ?? "off"; }',
      'index.tsx': [
        "import { type ReactNode } from 'react';",
        "import { View } from 'react-native';",
        "import { readFlags } from './flags';",
        'type Props = { children?: ReactNode; mode?: string };',
        'export function Frame(props: Props) {',
        '  const { children, mode } = props;',
        '  const label = readFlags(props);',
        '  return <View testID={label ?? mode}>{children}</View>;',
        '}',
      ].join('\n'),
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe(
    'children used outside the content of the view',
  );
});
