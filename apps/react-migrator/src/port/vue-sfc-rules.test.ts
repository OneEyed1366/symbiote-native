// General port rules, each on the smallest package that shows it, not on one real package's names
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../slow-compile.fixture';
import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import type {
  Component,
  ComponentPublicInstance,
  VNode,
} from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { componentOf, isSymbioteNode } from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { parseFile } from '../source-graph';
import { babelTypes as t } from '../source-graph';
import { PORT_STATUS } from './ledger';
import { PORT_TARGET } from './port-package';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import type { IPortedCase } from './rules-harness';

function memberNames(file: string, typeName: string): string[] {
  const statement = parseFile(file).program.body.find(
    each =>
      t.isExportNamedDeclaration(each) &&
      t.isTSInterfaceDeclaration(each.declaration) &&
      each.declaration.id.name === typeName,
  );
  const declaration = t.isExportNamedDeclaration(statement)
    ? statement.declaration
    : null;
  if (!t.isTSInterfaceDeclaration(declaration)) {
    throw new Error(`${typeName} is not an exported interface of ${file}`);
  }
  return declaration.body.body.flatMap(member =>
    t.isTSPropertySignature(member) && t.isIdentifier(member.key)
      ? [member.key.name]
      : [],
  );
}

type IImportedName = {
  source: string;
  imported: string;
  local: string;
  isType: boolean;
};

function importsOf(file: string): IImportedName[] {
  return parseFile(file).program.body.flatMap(statement => {
    if (!t.isImportDeclaration(statement)) return [];
    const isTypeDeclaration = statement.importKind === 'type';
    return statement.specifiers.flatMap(specifier => {
      if (
        !t.isImportSpecifier(specifier) ||
        !t.isIdentifier(specifier.imported)
      )
        return [];
      const isType = isTypeDeclaration || specifier.importKind === 'type';
      const { name: imported } = specifier.imported;
      return [
        {
          source: statement.source.value,
          imported,
          local: specifier.local.name,
          isType,
        },
      ];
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

    expect(imports.find(each => each.local === 'TurboModule')?.isType).toBe(
      true,
    );
    expect(
      imports.find(each => each.local === 'TurboModuleRegistry')?.isType,
    ).toBe(false);
  });

  it('keeps an enum among the names a star re-export passes on', () => {
    const ported = portSource('star-enum', {
      'index.ts': "export * from './types';",
      'types.ts': [
        'export type IEvent = { state: State };',
        "export enum State { RELEASE = 'release' }",
      ].join('\n'),
    });

    const index = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');

    expect(index).toMatch(/^export \{ State \} from ['"]\.\/types['"];$/m);
    expect(index).toMatch(
      /^export type \{ IEvent \} from ['"]\.\/types['"];$/m,
    );
  });

  it("takes a react-native type from the adapter's I-prefixed twin and projects ViewProps", () => {
    const ported = portSource('react-native-type', {
      'index.ts': [
        "import { type ViewProps } from 'react-native';",
        'export interface BoxProps extends ViewProps { inset?: number }',
      ].join('\n'),
    });

    expect(importsOf(join(ported.outDir, 'index.ts'))).toEqual([
      {
        source: '@symbiote-native/vue',
        imported: 'IViewProps',
        local: '_ViewProps',
        isType: true,
      },
    ]);
    const index = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
    expect(index).toMatch(/^type ViewProps = Omit<_ViewProps,/m);
  });

  it('marks type-only imports re-exported alongside values with type, as verbatimModuleSyntax requires', () => {
    const ported = portSource('mixed-type-reexport', {
      'colors.ts': 'export const colors = { bg: "#fff" };',
      'types.ts': 'export type ToolbarProps = { shown?: boolean };',
      'index.ts': [
        "import { colors } from './colors';",
        "import type { ToolbarProps } from './types';",
        'export { colors as DefaultTheme, ToolbarProps };',
      ].join('\n'),
    });

    const index = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');

    expect(index).toMatch(
      /^export \{ colors as DefaultTheme, type ToolbarProps \};$/m,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('marks a re-export of only type-only imports as export type', () => {
    const ported = portSource('all-type-reexport', {
      'types.ts': [
        'export type Alpha = { a: number };',
        'export interface Beta { b: string }',
      ].join('\n'),
      'index.ts': [
        "import type { Alpha } from './types';",
        "import { type Beta } from './types';",
        'export { Alpha, Beta };',
      ].join('\n'),
    });

    const index = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');

    expect(index).toMatch(/^export type \{ Alpha, Beta \};$/m);
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('marks local types re-exported alongside values with type, keeping declaration-merged values', () => {
    const ported = portSource('local-type-reexport', {
      'index.ts': [
        'type Local = { a: number };',
        'interface Shape { b: string }',
        'const count = 1;',
        'type Both = string;',
        'const Both = "both";',
        'export { Local, Shape, count, Both };',
      ].join('\n'),
    });

    const index = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');

    expect(index).toMatch(
      /^export \{ type Local, type Shape, count, Both \};$/m,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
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
    expect(memberNames(join(ported.outDir, 'index.ts'), 'BoxProps')).toEqual([
      'inset',
    ]);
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
    const ported = portSource(
      'ref-solid',
      forwarding(ROOT_REF),
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
    expect(generated(ported, 'index.tsx')).toContain('ref={props.ref}');
  });

  it('gives a Svelte component a rest to take the attachments, and runs them there', () => {
    const ported = portSource(
      'ref-svelte',
      forwarding(ROOT_REF),
      PORT_TARGET.svelte,
    );

    expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
    expect(generated(ported, 'Box.svelte')).toContain('...attachments');
    expect(generated(ported, 'Box.svelte')).toContain(
      '{@attach forwardAttachments(() => attachments)}',
    );
  });

  // `$el` is the root, so a parent is handed the methods of the node upstream's ref gets
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'hands a %s parent the node below the root',
    async target => {
      const jsx = '<View><Text ref={ref}>{label}</Text></View>';
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`ref-child/${target}`, forwarding(jsx), target);
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<
        (ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>) | null
      >(null);
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode => h(port.Box, { ref: instance, label: 'hi' }),
      });
      await nextTick();
      instance.value?.setNativeProps({ testID: 'taken' });
      await nextTick();
      const marked = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'taken',
      );
      unmount(ROOT_TAG);

      expect(marked.map(node => node.viewName)).toEqual(['RCTText']);
    },
  );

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

      expect(statusOf(ported, 'withLabel')).toBe(
        'a ref forwarded by a factory that spreads no props',
      );
    },
  );
});

it('keeps statics on a locally returned Solid component', () => {
  const ported = portSource(
    'solid-factory-statics',
    {
      'index.tsx': `
      import type { ComponentType } from 'react';
      export function withLabel(Leaf: ComponentType<{ label: string }>) {
        const Wrapped = (props: { label: string }) => <Leaf {...props} />;
        const Named = Object.assign(Wrapped, { fallback: () => 'default' });
        return Named;
      }
      export const fallback = withLabel(() => null).fallback();`,
    },
    PORT_TARGET.solid,
  );

  expect(statusOf(ported, 'withLabel')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('lowers a hook in a local component rendered by a Solid factory', () => {
  const ported = portSource(
    'solid-factory-local-effect',
    {
      'index.tsx': `
      import { View } from 'react-native';
      import { useEffect } from 'react';
      export function makeBox(onMount: () => void) {
        const Box = ({ label }: { label: string }) => {
          useEffect(onMount, []);
          return <View accessibilityLabel={label} />;
        };
        return (props: { label: string }) => <Box {...props} />;
      }`,
    },
    PORT_TARGET.solid,
  );

  expect(statusOf(ported, 'makeBox')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('types a native Text ref passed through a Solid prop', () => {
  const ported = portSource(
    'solid-native-text-ref-type',
    {
      'index.tsx': `
      import { Text } from 'react-native';
      import type { Ref } from 'react';
      type IProps = { innerRef?: Ref<Text> };
      export function Caption({ innerRef }: IProps) {
        return <Text ref={innerRef}>ready</Text>;
      }`,
    },
    PORT_TARGET.solid,
  );

  expect(statusOf(ported, 'Caption')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('keeps a typed spread and a mount-only guard inside a Solid factory', () => {
  const port = portSource(
    'solid-typed-factory-spread',
    {
      'index.tsx': `
    import { Text, type TextProps } from 'react-native';
    import { useEffect, useState } from 'react';
    export function makeCaption(source: string | undefined, load: (source: string) => void) {
      const Caption = ({ label }: { label: string }) => {
        const [ready, setReady] = useState(false);
        const shouldLoad = !ready && !!source;
        useEffect(() => {
          if (shouldLoad) load(source);
          setReady(true);
        }, []);
        const fields: TextProps = { accessibilityLabel: label };
        return <Text {...fields}>{label}</Text>;
      };
      return () => <Caption label="caption" />;
    }
  `,
    },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'makeCaption')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('keeps the generic props and named ref of a Solid factory wrapper', () => {
  const ported = portSource(
    'solid-typed-named-factory-ref',
    {
      'index.tsx': `
      import { Text } from 'react-native';
      import { forwardRef, type Ref } from 'react';
      type IProps = { label: string };
      export function makeCaption() {
        const Caption = ({ label, innerRef }: IProps & { innerRef?: Ref<Text> }) => (
          <Text ref={innerRef}>{label}</Text>
        );
        const Wrapper = forwardRef<Text, IProps>((props, ref) => <Caption innerRef={ref} {...props} />);
        return Object.assign(Wrapper, { fallback: 'none' });
      }`,
    },
    PORT_TARGET.solid,
  );

  expect(statusOf(ported, 'makeCaption')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
});

describe('the ledger of a port', () => {
  it.each(Object.values(PORT_TARGET))(
    'records a component once in %s, with its own outcome',
    target => {
      const ported = portSource(
        `ledger-once-${target}`,
        forwarding('<Text>{label}</Text>'),
        target,
      );

      // Angular has no component printer yet
      const outcome =
        target === PORT_TARGET.angular
          ? PORT_STATUS.refused
          : PORT_STATUS.ported;
      expect(ported.entries.map(each => [each.name, each.status])).toEqual([
        ['Box', outcome],
      ]);
    },
  );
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
    const port: { Label: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    fabric.reset();

    mount(ROOT_TAG, { render: (): VNode => h(port.Label, { title: 'hi' }) });
    await nextTick();

    expect(live.serialize(live.appRoot())).toBe(
      '#surface(RCTText(RCTRawText "hi"))',
    );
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
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'reaches that element as `$el` in %s',
    async target => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(
        `ref-provider/${target}`,
        { 'index.tsx': source },
        target,
      );
      if (statusOf(ported, 'Box') !== PORT_STATUS.ported) {
        expect(statusOf(ported, 'Box')).toBe(
          'a forwarded ref below the root: no rule yet',
        );
        return;
      }
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<ComponentPublicInstance | null>(null);
      fabric.reset();

      mount(ROOT_TAG, { render: (): VNode => h(port.Box, { ref: instance }) });
      await nextTick();
      const root: unknown = instance.value?.$el;
      unmount(ROOT_TAG);

      expect(isSymbioteNode(root) ? componentOf(root) : typeof root).toBe(
        'RCTView',
      );
    },
  );

  // Not the root there, so the parent gets the methods of the View instead of `$el`
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'is handed out in %s next to a sibling',
    target => {
      // `label` is read by nothing, which tsc passes in a parameter and must pass in the port
      const siblings = source.replace(
        '<View ref={ref} />',
        '<View ref={ref} /><View />',
      );
      const ported = portSource(
        `ref-provider-pair/${target}`,
        { 'index.tsx': siblings },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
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

  // `.then(setX)` is how upstream hooks take their first reading
  it('hands the setter itself on, for a value and then an updater', async () => {
    const passed = source.replace(
      '    listeners.add(listener);\n',
      [
        '    listeners.add(listener);',
        '    Promise.resolve(5).then(setCount);',
        '    Promise.resolve((previous: number) => previous + 2).then(setCount);',
        '',
      ].join('\n'),
    );
    const ported = portSource('hook-setter-value', { 'index.ts': passed });
    const port: ICounterPort = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const screen = await mountCounter(port);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(screen()).toBe('#surface(RCTText(RCTRawText "count=7"))');
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
    unmount(ROOT_TAG);
  });

  // The setter takes a state declared after its own, which must be read through `.value` too
  it('hands a setter the value of a state declared later', async () => {
    const later = source
      .replace(
        '  useEffect(() => {\n',
        '  const [start] = useState(7);\n  useEffect(() => {\n',
      )
      .replace(
        '    listeners.add(listener);\n',
        '    listeners.add(listener);\n    setCount(start);\n',
      );
    const ported = portSource('hook-later-state', { 'index.ts': later });
    const port: ICounterPort = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const screen = await mountCounter(port);

    expect(screen()).toBe('#surface(RCTText(RCTRawText "count=7"))');
    unmount(ROOT_TAG);
  });

  it('subscribes on mount and repaints its component with each value', async () => {
    const ported = portSource('hook-state-effect', { 'index.ts': source });
    const port: ICounterPort = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const screen = await mountCounter(port);

    port.emit(3);
    await nextTick();

    expect(screen()).toBe('#surface(RCTText(RCTRawText "count=3"))');
    unmount(ROOT_TAG);
  });

  it('ports the same hook declared as an arrow function', async () => {
    const arrow = source.replace(
      'export function useCount(): number {',
      'export const useCount = (): number => {',
    );
    const ported = portSource('hook-arrow', { 'index.ts': arrow });
    const port: ICounterPort = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const screen = await mountCounter(port);

    port.emit(4);
    await nextTick();

    expect(screen()).toBe('#surface(RCTText(RCTRawText "count=4"))');
    unmount(ROOT_TAG);
  });

  it('runs the cleanup on unmount, so the listener is gone', async () => {
    const ported = portSource('hook-state-effect-cleanup', {
      'index.ts': source,
    });
    const port: ICounterPort = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    await mountCounter(port);
    const whileMounted = port.listenerCount();

    unmount(ROOT_TAG);

    expect([whileMounted, port.listenerCount()]).toEqual([1, 0]);
  });
});

// A source the generator has no rule for is one refusal in the ledger, never a crashed port
describe('a form with no rule yet', () => {
  it.each([PORT_TARGET.vueTsx, PORT_TARGET.solid])(
    'is refused in %s for a prop member used as a JSX tag',
    target => {
      const ported = portSource(
        `prop-member-as-tag-${target}`,
        {
          'index.tsx': [
            "import * as React from 'react';",
            'export const Slot = ({ as: Tag }: { as: { Item: React.ComponentType } }) => <Tag.Item />;',
          ].join('\n'),
        },
        target,
      );

      expect(statusOf(ported, 'Slot')).toBe('JSX member tag');
    },
  );
});
