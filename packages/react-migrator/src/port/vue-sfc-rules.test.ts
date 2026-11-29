// General port rules, each on the smallest package that shows it, not on one real package's names
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import type { Component, ComponentPublicInstance, VNode } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { componentOf, isSymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/vue';
import { createLiveTree, installRecordingFabric } from '@symbiote-native/test-utils';
import { parseFile } from '../source-graph';
import { babelTypes as t } from '../source-graph';
import { PORT_STATUS } from './ledger';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';
import type { IPortedCase } from './rules-harness';

function memberNames(file: string, typeName: string): string[] {
  const statement = parseFile(file).program.body.find(
    each =>
      t.isExportNamedDeclaration(each) &&
      t.isTSInterfaceDeclaration(each.declaration) &&
      each.declaration.id.name === typeName,
  );
  const declaration = t.isExportNamedDeclaration(statement) ? statement.declaration : null;
  if (!t.isTSInterfaceDeclaration(declaration)) {
    throw new Error(`${typeName} is not an exported interface of ${file}`);
  }
  return declaration.body.body.flatMap(member =>
    t.isTSPropertySignature(member) && t.isIdentifier(member.key) ? [member.key.name] : [],
  );
}

type IImportedName = { source: string; imported: string; local: string; isType: boolean };

function importsOf(file: string): IImportedName[] {
  return parseFile(file).program.body.flatMap(statement => {
    if (!t.isImportDeclaration(statement)) return [];
    const isTypeDeclaration = statement.importKind === 'type';
    return statement.specifiers.flatMap(specifier => {
      if (!t.isImportSpecifier(specifier) || !t.isIdentifier(specifier.imported)) return [];
      const isType = isTypeDeclaration || specifier.importKind === 'type';
      const { name: imported } = specifier.imported;
      return [{ source: statement.source.value, imported, local: specifier.local.name, isType }];
    });
  });
}

describe('imports of a ported module', () => {
  it('imports a name used only as a type as a type, as verbatimModuleSyntax requires', () => {
    const ported = portSource('type-only-specifier', {
      'index.ts': [
        "import { TurboModule, TurboModuleRegistry } from 'react-native';",
        'export interface Spec extends TurboModule { read(): number }',
        "export default TurboModuleRegistry.get<Spec>('Reader');",
      ].join('\n'),
    });

    const imports = importsOf(join(ported.outDir, 'index.ts'));

    expect(imports.find(each => each.local === 'TurboModule')?.isType).toBe(true);
    expect(imports.find(each => each.local === 'TurboModuleRegistry')?.isType).toBe(false);
  });

  it("takes a react-native type from the adapter's I-prefixed twin, keeping the local name", () => {
    const ported = portSource('react-native-type', {
      'index.ts': [
        "import { type ViewProps } from 'react-native';",
        'export interface BoxProps extends ViewProps { inset?: number }',
      ].join('\n'),
    });

    expect(importsOf(join(ported.outDir, 'index.ts'))).toEqual([
      { source: '@symbiote-native/vue', imported: 'IViewProps', local: 'ViewProps', isType: true },
    ]);
  });
});

describe('a props type of a component', () => {
  it('keeps its own members and loses the ref, which Vue takes as a template ref', () => {
    const ported = portSource('props-type-ref', {
      'index.tsx': [
        "import * as React from 'react';",
        "import type { View, ViewProps } from 'react-native';",
        'export interface BoxProps extends ViewProps {',
        '  ref?: React.Ref<View>;',
        '  children?: React.ReactNode;',
        '  inset?: number;',
        '}',
      ].join('\n'),
    });

    expect(statusOf(ported, 'BoxProps')).toBe(PORT_STATUS.ported);
    expect(memberNames(join(ported.outDir, 'index.ts'), 'BoxProps')).toEqual(['inset']);
  });
});

const forwarding = (jsx: string): Record<string, string> => ({
  'index.tsx': [
    "import * as React from 'react';",
    "import { Text, View } from 'react-native';",
    `export const Box = React.forwardRef(({ label }: { label: string }, ref) => ${jsx});`,
  ].join('\n'),
});

const generated = (ported: IPortedCase, file: string): string =>
  readFileSync(join(ported.outDir, file), 'utf8');

describe('a ref a component forwards, with no rest spread to carry it', () => {
  const ROOT_REF = '<Text ref={ref}>{label}</Text>';

  it('stays on its element in Solid, read off the props', () => {
    const ported = portSource('ref-solid', forwarding(ROOT_REF), PORT_TARGET.solid);

    expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
    expect(generated(ported, 'index.tsx')).toContain('ref={props.ref}');
  });

  it('gives a Svelte component a rest to take the attachments, and runs them there', () => {
    const ported = portSource('ref-svelte', forwarding(ROOT_REF), PORT_TARGET.svelte);

    expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
    expect(generated(ported, 'Box.svelte')).toContain('...attachments');
    expect(generated(ported, 'Box.svelte')).toContain('{@attach forwardAttachments(() => attachments)}');
  });

  // `$el` is the root, so a Vue parent would be handed another node than upstream's ref gets
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])('is refused in %s when it is not on the root', target => {
    const jsx = '<View><Text ref={ref}>{label}</Text></View>';
    const ported = portSource(`ref-child-${target}`, forwarding(jsx), target);

    expect(statusOf(ported, 'Box')).toBe('a forwarded ref below the root: no rule yet');
  });

  it.each([PORT_TARGET.solid, PORT_TARGET.svelte])(
    'is refused in %s when a factory does not spread its props to the element',
    target => {
      const ported = portSource(
        `ref-factory-${target}`,
        {
          'index.tsx': [
            "import * as React from 'react';",
            'export function withLabel(Wrapped: React.ComponentType<{ title: string }>) {',
            '  return React.forwardRef((props: { label: string }, ref) => (',
            '    <Wrapped title={props.label} ref={ref} />',
            '  ));',
            '}',
          ].join('\n'),
        },
        target,
      );

      expect(statusOf(ported, 'withLabel')).toBe('a ref forwarded by a factory that spreads no props');
    },
  );
});

describe('the ledger of a port', () => {
  it.each(Object.values(PORT_TARGET))('records a component once in %s, with its own outcome', target => {
    const ported = portSource(`ledger-once-${target}`, forwarding('<Text>{label}</Text>'), target);

    // Angular has no component printer yet
    const outcome = target === PORT_TARGET.angular ? PORT_STATUS.refused : PORT_STATUS.ported;
    expect(ported.entries.map(each => [each.name, each.status])).toEqual([['Box', outcome]]);
  });
});

describe('a component that takes its props whole', () => {
  it('renders like one destructuring them in its signature, when it only destructures them', async () => {
    const ported = portSource('props-whole', {
      'index.tsx': [
        "import * as React from 'react';",
        "import { Text } from 'react-native';",
        'export const Label = (props: { title: string }) => {',
        '  const { title } = props;',
        '  return <Text>{title}</Text>;',
        '};',
      ].join('\n'),
    });
    const port: { Label: Component } = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));
    fabric.reset();

    mount(ROOT_TAG, { render: (): VNode => h(port.Label, { title: 'hi' }) });
    await nextTick();

    expect(live.serialize(live.appRoot())).toBe('#surface(RCTText(RCTRawText "hi"))');
    unmount(ROOT_TAG);
  });
});

// A store outside React, the shape of `Dimensions` or a native event emitter
const COUNTER_STORE = [
  'const listeners = new Set<(next: number) => void>();',
  'export const emit = (next: number): void => listeners.forEach(listener => listener(next));',
  'export const listenerCount = (): number => listeners.size;',
].join('\n');

type ICounterPort = {
  emit: (next: number) => void;
  listenerCount: () => number;
  useCount: () => { value: number };
};

const ROOT_TAG = 90_618;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

async function mountCounter(port: ICounterPort): Promise<() => string> {
  const Probe = defineComponent(() => {
    const count = port.useCount();
    return (): VNode => h('text', null, `count=${count.value}`);
  });
  fabric.reset();
  mount(ROOT_TAG, { render: (): VNode => h(Probe) });
  await nextTick();
  return () => live.serialize(live.appRoot());
}

describe('a forwarded ref under a context Provider', () => {
  const source = [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'const Depth = React.createContext(0);',
    'export const Box = React.forwardRef(({ label }: { label?: string }, ref) => (',
    '  <Depth.Provider value={1}>',
    '    <View ref={ref} />',
    '  </Depth.Provider>',
    '));',
  ].join('\n');

  // A Fragment root would make `$el` its empty anchor, so the parent has to be handed the View
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])('reaches that element as `$el` in %s', async target => {
    // vitest compiles Vue JSX only under a `vue-tsx` folder
    const ported = portSource(`ref-provider/${target}`, { 'index.tsx': source }, target);
    if (statusOf(ported, 'Box') !== PORT_STATUS.ported) {
      expect(statusOf(ported, 'Box')).toBe('a forwarded ref below the root: no rule yet');
      return;
    }
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const port: { Box: Component } = await import(/* @vite-ignore */ join(ported.outDir, entry));
    const instance = shallowRef<ComponentPublicInstance | null>(null);
    fabric.reset();

    mount(ROOT_TAG, { render: (): VNode => h(port.Box, { ref: instance }) });
    await nextTick();
    const root: unknown = instance.value?.$el;
    unmount(ROOT_TAG);

    expect(isSymbioteNode(root) ? componentOf(root) : typeof root).toBe('RCTView');
  });

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])('is refused in %s next to a sibling', target => {
    const siblings = source.replace('<View ref={ref} />', '<View ref={ref} /><View />');
    const ported = portSource(`ref-provider-pair/${target}`, { 'index.tsx': siblings }, target);

    expect(statusOf(ported, 'Box')).toBe('a forwarded ref below the root: no rule yet');
  });
});

describe('a custom hook with state and a mount effect', () => {
  const source = [
    "import { useEffect, useState } from 'react';",
    COUNTER_STORE,
    'export function useCount(): number {',
    '  const [count, setCount] = useState(0);',
    '  useEffect(() => {',
    '    const listener = (next: number) => setCount(next);',
    '    listeners.add(listener);',
    '    return () => {',
    '      listeners.delete(listener);',
    '    };',
    '  }, []);',
    '  return count;',
    '}',
  ].join('\n');

  it('subscribes on mount and repaints its component with each value', async () => {
    const ported = portSource('hook-state-effect', { 'index.ts': source });
    const port: ICounterPort = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));
    const screen = await mountCounter(port);

    port.emit(3);
    await nextTick();

    expect(screen()).toBe('#surface(RCTText(RCTRawText "count=3"))');
    unmount(ROOT_TAG);
  });

  it('ports the same hook declared as an arrow function', async () => {
    const arrow = source.replace('export function useCount(): number {', 'export const useCount = (): number => {');
    const ported = portSource('hook-arrow', { 'index.ts': arrow });
    const port: ICounterPort = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));
    const screen = await mountCounter(port);

    port.emit(4);
    await nextTick();

    expect(screen()).toBe('#surface(RCTText(RCTRawText "count=4"))');
    unmount(ROOT_TAG);
  });

  it('runs the cleanup on unmount, so the listener is gone', async () => {
    const ported = portSource('hook-state-effect-cleanup', { 'index.ts': source });
    const port: ICounterPort = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));
    await mountCounter(port);
    const whileMounted = port.listenerCount();

    unmount(ROOT_TAG);

    expect([whileMounted, port.listenerCount()]).toEqual([1, 0]);
  });
});

// A source the generator has no rule for is one refusal in the ledger, never a crashed port
describe('a form with no rule yet', () => {
  it.each([PORT_TARGET.vueTsx, PORT_TARGET.solid])('is refused in %s for a prop used as a JSX tag', target => {
    const ported = portSource(
      `prop-as-tag-${target}`,
      {
        'index.tsx': [
          "import * as React from 'react';",
          'export const Slot = ({ as: Tag }: { as: React.ComponentType }) => <Tag />;',
        ].join('\n'),
      },
      target,
    );

    expect(statusOf(ported, 'Slot')).toBe('Tag is used as a JSX tag: no rule yet');
  });

  it('is refused in svelte for an effect, which has no copied helper there', () => {
    const source = [
      "import { useEffect } from 'react';",
      COUNTER_STORE,
      'export function useListening(): void {',
      '  useEffect(() => {',
      '    listeners.clear();',
      '  }, []);',
      '}',
    ].join('\n');
    const ported = portSource('effect-svelte', { 'index.ts': source }, PORT_TARGET.svelte);

    expect(statusOf(ported, 'useListening')).toBe('useEffect has no helper on this target yet');
  });
});
