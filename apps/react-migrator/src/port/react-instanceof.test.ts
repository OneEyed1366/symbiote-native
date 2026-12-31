import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_STATUS } from './ledger';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const NON_REACT_TARGETS = Object.values(PORT_TARGET).filter(
  target => target !== PORT_TARGET.react,
);

const webAttachFiles = {
  'index.ts': "export * from './check.web';",
  'check.web.ts': `
    import React, { Component, PureComponent } from 'react';
    export function isSupported(view: unknown, reads: number[]): boolean {
      const next = () => {
        reads.push(1);
        return view;
      };
      return (
        view instanceof React.Component ||
        view instanceof PureComponent ||
        next() instanceof Component
      );
    }
    export function isShadowed(view: unknown, Component: new () => object): boolean {
      return view instanceof Component;
    }
    export const leaksValue = () => React.Component;`,
};

describe('instanceof React.Component checks on non-React targets', () => {
  it.each(NON_REACT_TARGETS)(
    'preserves web class checks and shadowed bindings while refusing other value reads in %s',
    target => {
      const port = portSource(
        `react-instanceof/${target}`,
        webAttachFiles,
        target,
      );
      expect(statusOf(port, 'isSupported')).toBe(PORT_STATUS.ported);
      expect(statusOf(port, 'isShadowed')).toBe(PORT_STATUS.ported);
      expect(statusOf(port, 'leaksValue')).toBe('React API React has no rule');
    },
  );

  it('evaluates side effects on the left-hand side and preserves shadowed instanceof at runtime', async () => {
    const port = portSource(
      'react-instanceof/live',
      {
        'index.ts': "export * from './check.web';",
        'check.web.ts': `
          import React, { Component, PureComponent } from 'react';
          export function isSupported(view: unknown, reads: number[]): boolean {
            const next = () => {
              reads.push(1);
              return view;
            };
            return (
              view instanceof React.Component ||
              view instanceof PureComponent ||
              next() instanceof Component
            );
          }
          export function isShadowed(view: unknown, Component: new () => object): boolean {
            return view instanceof Component;
          }`,
      },
      PORT_TARGET.vueSfc,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
    const api = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const reads: number[] = [];
    expect(api.isSupported({}, reads)).toBe(false);
    expect(reads).toEqual([1]);
    class LocalBox {}
    expect(api.isShadowed(new LocalBox(), LocalBox)).toBe(true);
    expect(api.isShadowed({}, LocalBox)).toBe(false);
  });

  it('keeps instanceof React.Component untouched on the react target', () => {
    const port = portSource(
      'react-instanceof/react',
      {
        'index.ts': `
          import React from 'react';
          export const check = (view: unknown): boolean => view instanceof React.Component;`,
      },
      PORT_TARGET.react,
    );
    expect(statusOf(port, 'check')).toBe(PORT_STATUS.ported);
    expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  });
});
