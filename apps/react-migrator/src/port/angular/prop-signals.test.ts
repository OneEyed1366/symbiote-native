import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { describe, expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { parseSource, traverse } from '../../source-graph';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';
import { settleBodyReads } from './prop-signals';

describe('angular prop signals in setup-time ref initializers', () => {
  it('ports useRef(...).current initialized from a prop signal', () => {
    const source = [
      "import { useEffect, useRef } from 'react';",
      "import { View } from 'react-native';",
      'type Entry = { translucent: boolean };',
      'const apply = (_entry: Entry) => {};',
      'export function Effects({ translucent }: { translucent?: boolean }) {',
      '  const entry = useRef<Entry>({ translucent: Boolean(translucent) }).current;',
      '  useEffect(() => {',
      '    entry.translucent = Boolean(translucent);',
      '    apply(entry);',
      '  }, [entry, translucent]);',
      '  return <View />;',
      '}',
    ].join('\n');

    const port = portSource(
      'angular-stable-ref-prop-init',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Effects')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  });

  it('ports useRef(...) initialized from a prop signal', () => {
    const source = [
      "import { useEffect, useRef } from 'react';",
      "import { View } from 'react-native';",
      'export function Boxed({ tag }: { tag?: string }) {',
      '  const latest = useRef(tag);',
      '  useEffect(() => {',
      '    latest.current = tag;',
      '  }, [tag]);',
      '  return <View />;',
      '}',
    ].join('\n');

    const port = portSource(
      'angular-ref-prop-init',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Boxed')).toBe('ported');
    buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  });

  it('seeds the ref with the memo value and commits each updated value', async () => {
    const source = [
      "import { useEffect, useMemo, useRef } from 'react';",
      "import { View } from 'react-native';",
      'export const snapshots: (string | undefined)[][] = [];',
      'export function Detector({ tag }: { tag?: string }) {',
      '  const bag = useMemo(() => ({ tag }), [tag]);',
      '  const committed = useRef(bag);',
      '  useEffect(() => {',
      '    snapshots.push([committed.current.tag, bag.tag]);',
      '    committed.current = bag;',
      '  }, [bag]);',
      '  return <View />;',
      '}',
    ].join('\n');

    const port = portSource(
      'angular-ref-memo-init',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Detector')).toBe('ported');
    const dir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], dir);
    const { Detector, snapshots } = await import(
      /* @vite-ignore */ `${dir}/index.js`
    );
    const tag = signal('first');
    @Component({
      selector: 'memo-ref-parent',
      imports: [Detector],
      template: '<Detector [tag]="tag()"></Detector>',
    })
    class Parent {
      readonly tag = tag;
    }
    registerComposedComponent('memo-ref-parent');
    installRecordingFabric();
    const root = 91_678;
    mount(root, Parent);
    try {
      for (const value of ['first', 'second', 'third']) {
        tag.set(value);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      expect(snapshots).toEqual([
        ['first', 'first'],
        ['first', 'second'],
        ['second', 'third'],
      ]);
    } finally {
      unmount(root);
    }
  });

  it('still refuses a signal read directly in the body outside a ref, hook, or state initializer', () => {
    const ast = parseSource(
      [
        'function setupDirect(active: () => boolean) {',
        '  const derived = Boolean(active());',
        '  return derived;',
        '}',
      ].join('\n'),
      'direct.ts',
    );
    expect(() => {
      traverse(ast, {
        FunctionDeclaration(path) {
          settleBodyReads(path, ['active']);
        },
      });
    }).toThrow(
      'active is read once in the body: no rule for a value derived there',
    );
  });
});
