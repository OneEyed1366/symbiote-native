import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
import React, { useCallback, type PropsWithChildren, type Ref } from 'react';
type Handle = Ref<unknown> | undefined;
type Capture = (event: string) => boolean;
type Props = PropsWithChildren<{ ref?: Handle; onCapture?: Capture }>;
function assign(ref: Handle, value: unknown) {
  if (typeof ref === 'function') return ref(value);
  if (ref) ref.current = value;
}
export const Relay: React.FunctionComponent<Props> = ({ ref, children, onCapture }) => {
  let child: any;
  try { child = React.Children.only(children); }
  catch { throw new Error('one element required'); }
  const inner = child.props.ref as Handle;
  const attach = useCallback((value: unknown) => {
    const a = assign(inner, value);
    const b = assign(ref, value);
    if (typeof a !== 'function' && typeof b !== 'function') return undefined;
    return () => {
      if (typeof a === 'function') a(); else assign(inner, null);
      if (typeof b === 'function') b(); else assign(ref, null);
    };
  }, [inner, ref]);
  const capture = child.props.onCapture as Capture | undefined;
  const handle = useCallback((event: string) => {
    onCapture?.(event);
    return capture?.(event) ?? false;
  }, [onCapture, capture]);
  return React.cloneElement(child, { collapsable: false, ref: attach, onCapture: handle }, child.props.children);
};`;

const targets = [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx, PORT_TARGET.solid];
it.each(targets)('ports a single-child ref relay in %s', target => {
  const result = portSource(`relay/${target}`, { 'index.tsx': source }, target);
  expect(statusOf(result, 'Relay')).toBe('ported');
  expect(typecheckPort(result.outDir, target)).toEqual([]);
  const emitted = readFileSync(join(result.outDir, result.entryOut), 'utf8');
  expect(emitted).toContain('static forwardsRefProp = true;');
  expect(emitted).toContain('children?: unknown;');
});

it('keeps inline children props without adding a duplicate intersection', () => {
  const inline = `
import React, { useCallback, type Ref } from 'react';
export function Relay({ ref, children }: { ref?: Ref<unknown>; children?: unknown }) {
  const child: any = React.Children.only(children);
  const attach = useCallback((value: unknown) => {
    if (typeof ref === 'function') ref(value);
  }, [ref]);
  return React.cloneElement(child, { ref: attach });
}`;
  const result = portSource(
    'relay/inline-children',
    { 'index.tsx': inline },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(result, 'Relay')).toBe('ported');
  const emitted = readFileSync(join(result.outDir, result.entryOut), 'utf8');
  expect(emitted).toContain('static forwardsRefProp = true;');
  expect(emitted).not.toContain('& {\n  children?: unknown;\n}');
});

it('leaves components outside the single-child ref relay shape unported by this rule', () => {
  const missingRef = `
import React, { useCallback } from 'react';
export function NoRef({ children }: { children?: unknown }) {
  const child: any = React.Children.only(children);
  const attach = useCallback((value: unknown) => value, []);
  return React.cloneElement(child, { ref: attach });
}`;
  const extraHook = `
import React, { useCallback, useState, type Ref } from 'react';
export function Stateful({ ref, children }: { ref?: Ref<unknown>; children?: unknown }) {
  const [count] = useState(0);
  const child: any = React.Children.only(children);
  const attach = useCallback((value: unknown) => count && value, [count, ref]);
  return React.cloneElement(child, { ref: attach });
}`;
  const noRefResult = portSource(
    'relay/no-ref',
    { 'index.tsx': missingRef },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(noRefResult, 'NoRef')).toBe(
    'React API useCallback has no rule',
  );
  expect(existsSync(join(noRefResult.outDir, noRefResult.entryOut))).toBe(
    false,
  );
  const statefulResult = portSource(
    'relay/stateful',
    { 'index.tsx': extraHook },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(statefulResult, 'Stateful')).toBe(
    'React API useState has no rule',
  );
  expect(existsSync(join(statefulResult.outDir, statefulResult.entryOut))).toBe(
    false,
  );
});
