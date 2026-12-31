import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('solid factory type preservation', () => {
  it('types the callback parameter when lowering a typed local useRef attribute', () => {
    const ported = portSource(
      'solid-factory-typed-local-ref',
      {
        'index.tsx': [
          'import React, { useRef } from "react";',
          'import { View } from "react-native";',
          'export function wrap<P extends object>(Component: React.ComponentType<P>) {',
          '  const Wrapper = (props: P) => {',
          '    const innerRef = useRef<React.ComponentType<P>>(null);',
          '    return (',
          '      <View>',
          '        <Component {...props} ref={innerRef} />',
          '      </View>',
          '    );',
          '  };',
          '  return Wrapper;',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'wrap')).toBe('ported');
    const emitted = readFileSync(join(ported.outDir, 'index.tsx'), 'utf8');
    expect(emitted).toContain('(value: Component<P> | null)');
    const errors = typecheckPort(ported.outDir, PORT_TARGET.solid);
    expect(
      errors.some(error => error.includes("implicitly has an 'any' type")),
    ).toBe(false);
  });

  it('keeps displayName readable on a factory Component parameter', () => {
    const ported = portSource(
      'solid-factory-display-name',
      {
        'index.tsx': [
          'import React from "react";',
          'const Shell = ({ children }: { children?: React.ReactNode }) => <>{children}</>;',
          'export function wrap<P extends object>(Component: React.ComponentType<P>) {',
          '  const Wrapper = (props: P) => (',
          '    <Shell>',
          '      <Component {...props} />',
          '    </Shell>',
          '  );',
          '  Wrapper.displayName = Component?.displayName || "Wrapper";',
          '  return Wrapper;',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'wrap')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });
});
