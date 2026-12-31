import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])('native wrapper refs in %s', target => {
  it('keeps host methods on aliased native controls in factory type arguments', () => {
    const files = {
      'index.ts': `
        import React, { type ElementRef as Instance } from 'react';
        import { ScrollView as Scroll, Switch as Toggle, RefreshControl as Refresh } from 'react-native';
        import { TextInput as Field } from 'react-native';
        function wrap<T>(visit: (node: T) => void) { return visit; }
        export const input = wrap<React.ComponentRef<typeof Field>>(node => node.focus());
        export const scroll = wrap<React.ComponentRef<typeof Scroll>>(node => node.measure(() => {}));
        export const toggle = wrap<Instance<typeof Toggle>>(node => node.measure(() => {}));
        export const refresh = wrap<React.ComponentRef<typeof Refresh>>(node => node.measure(() => {}));
      `,
    };
    const ported = portSource(`native-wrapper-refs/${target}`, files, target);
    for (const name of ['input', 'scroll', 'toggle', 'refresh']) {
      expect(statusOf(ported, name)).toBe('ported');
    }
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('uses the same scroll host for an initialized ref and a component ref', () => {
    const port = portSource(
      `scroll-ref-cell/${target}`,
      {
        'extra.ts': 'export type Scroll = number;',
        'index.ts': `
        import React, { useRef as box, type ComponentRef } from 'react';
        import { ScrollView as Scroll } from 'react-native';
        import type * as Extra from './extra';
        export type Other = Extra.Scroll;
        export type Handle = ComponentRef<typeof Scroll>;
        export function useScrollHost() {
          const cell = box<Scroll>(null);
          const second = React.useRef<Scroll>(null);
          const current: Handle | null = cell.current;
          const other: Handle | null = second.current;
          return { current, other };
        }`,
      },
      target,
    );
    expect(statusOf(port, 'useScrollHost')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });

  it('refuses unrelated component refs and runtime React reads', () => {
    const files = {
      'index.ts': `
        import React from 'react';
        import { Switch } from 'react-native';
        import { ScrollView } from './custom';
        export type Custom = React.ComponentRef<typeof ScrollView>;
        export function change(node: React.ComponentRef<typeof Switch>) {
          React.startTransition(() => node.focus());
        }
      `,
      'custom.ts': 'export function ScrollView() { return null; }',
    };
    const ported = portSource(`native-wrapper-reject/${target}`, files, target);
    for (const name of ['Custom', 'change']) {
      expect(statusOf(ported, name)).toBe('React API React has no rule');
    }
  });
});
