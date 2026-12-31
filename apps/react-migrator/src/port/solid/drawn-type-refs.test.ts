import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { portPackage } from '../port-package.ts';
import { PORT_TARGET } from '../targets';

const roots: string[] = [];

function portInTemp(files: Record<string, string>) {
  const root = mkdtempSync(
    fileURLToPath(new URL('../../../.solid-drawn-refs-', import.meta.url)),
  );
  roots.push(root);
  const inDir = join(root, 'in');
  const outDir = join(root, 'out');
  for (const [rel, code] of Object.entries(files)) {
    mkdirSync(dirname(join(inDir, rel)), { recursive: true });
    writeFileSync(join(inDir, rel), code);
  }
  const report = portPackage(inDir, outDir, PORT_TARGET.solid);
  return {
    outDir,
    statusOf: (name: string) => {
      const entry = report.entries.find(each => each.name === name);
      return entry?.reason ?? entry?.status;
    },
  };
}

afterEach(() => {
  while (roots.length > 0)
    rmSync(roots.pop()!, { recursive: true, force: true });
});

const GENERIC_TOUCHABLE = [
  'import * as React from "react";',
  'import { Component } from "react";',
  'import { View } from "react-native";',
  'export interface IGenericTouchableProps { label?: string }',
  'export default class GenericTouchable extends Component<IGenericTouchableProps, { active: boolean }> {',
  '  state = { active: false };',
  '  setActive(active: boolean) { this.setState({ active }); }',
  '  render() { return <View>{this.props.label}</View>; }',
  '}',
  '',
].join('\n');

describe('Solid type references to imported kept-drawn classes', () => {
  it('rewrites type positions to the exported instance class while keeping value and typeof uses on the component', () => {
    const ported = portInTemp({
      'GenericTouchable.tsx': GENERIC_TOUCHABLE,
      'TouchableWithoutFeedback.tsx': [
        'import type { PropsWithChildren } from "react";',
        'import * as React from "react";',
        'import GenericTouchable from "./GenericTouchable";',
        'import type { IGenericTouchableProps } from "./GenericTouchable";',
        '',
        'export interface IHolder {',
        '  handle?: GenericTouchable;',
        '  ref?: React.Ref<GenericTouchable>;',
        '  ctor: typeof GenericTouchable;',
        '}',
        'export interface ISub extends GenericTouchable { extra?: string }',
        'export type HolderAlias = PropsWithChildren<IGenericTouchableProps> & {',
        '  sub?: ISub;',
        '  current: GenericTouchable | null;',
        '  ref?: React.Ref<GenericTouchable>;',
        '};',
        'export const Box = ({ label, ...rest }: IGenericTouchableProps & {',
        '  ref?: React.Ref<GenericTouchable>;',
        '}) => (',
        '  <GenericTouchable label={label} {...rest} />',
        ');',
        'export default Box;',
        '',
      ].join('\n'),
      'index.ts': [
        "export { default as GenericTouchable } from './GenericTouchable';",
        "export { Box } from './TouchableWithoutFeedback';",
        "export type { HolderAlias, IHolder } from './TouchableWithoutFeedback';",
        '',
      ].join('\n'),
    });

    expect(ported.statusOf('GenericTouchable')).toBe('ported');
    expect(ported.statusOf('Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);

    const emitted = readFileSync(
      join(ported.outDir, 'TouchableWithoutFeedback.tsx'),
      'utf8',
    );
    expect(emitted).not.toContain('as any');
    expect(emitted).not.toMatch(/React\.Ref<GenericTouchable>/);
    expect(emitted).not.toMatch(/extends GenericTouchable\b/);
    expect(emitted).toMatch(/GenericTouchableElement/);
    expect(emitted).toContain('typeof GenericTouchable');
    expect(emitted).toContain('<GenericTouchable');
    expect(emitted).toContain('import GenericTouchable from');
  });
});
