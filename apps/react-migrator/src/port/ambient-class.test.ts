// `declare class` names a type for a ref, as a web view does for its desktop views
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'RNTBoxNativeComponent.ts': [
    "import type { ViewProps } from 'react-native';",
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    'export interface NativeProps extends ViewProps {}',
    "export default codegenNativeComponent<NativeProps>('RNTBox');",
  ].join('\n'),
  'index.tsx': [
    "import { Component } from 'react';",
    "import RNTBox from './RNTBoxNativeComponent';",
    'type IProps = { id: string };',
    'declare class NativeBoxComponent extends Component<IProps> {}',
    'export type IBoxClass = typeof NativeBoxComponent;',
    'export function Box({ id }: IProps) {',
    '  return <RNTBox testID={id} />;',
    '}',
  ].join('\n'),
};

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
  PORT_TARGET.angular,
];

describe.each(TARGETS)('an ambient class, in %s', target => {
  it('stays a type, free of React', () => {
    const ported = portSource(`ambient-class/${target}`, FILES, target);
    const written = readdirSync(ported.outDir)
      .filter(name => name.startsWith('index'))
      .map(name => readFileSync(join(ported.outDir, name), 'utf8'))
      .join('\n');

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(statusOf(ported, 'NativeBoxComponent')).toBe('ported');
    expect(written).toContain('declare class NativeBoxComponent');
    expect(written).not.toMatch(/from ["']react["']/);
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
