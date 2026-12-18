import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = [
  "import type { PropsWithChildren, ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'export function usePages({ children }: IHookOptions) { return children; }',
  'export type IHookOptions = { children: ReactNode };',
  'export type IWrappedOptions = PropsWithChildren<{ path: string }>;',
  'export const useNestedPages = (options: IWrappedOptions) => options.children;',
  'export type IHostProps = { id: string; children?: ReactNode };',
  'export function Host({ id, children }: IHostProps) {',
  '  return <View testID={id}>{children}</View>;',
  '}',
].join('\n');

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'keeps children in hook inputs while components take a slot in %s',
  target => {
    const port = portSource(
      `hook-child-input-${target}`,
      { 'index.tsx': source },
      target,
    );
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const code = readFileSync(join(port.outDir, entry), 'utf8');

    expect(typecheckPort(port.outDir, target)).toEqual([]);
    expect(code).toMatch(/export type IHookOptions = \{\s*children:/);
    expect(code).toMatch(/export type IHostProps = \{\s*id: string;?\s*\}/);
  },
);
