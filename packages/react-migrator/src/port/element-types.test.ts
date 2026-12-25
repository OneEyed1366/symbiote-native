// A signature that names React's element type names the target's own, as a hand port does
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

// The type each target draws an element with, as it is written in the port
const ELEMENT = {
  [PORT_TARGET.vueSfc]: 'VNode',
  [PORT_TARGET.vueTsx]: 'VNode',
  [PORT_TARGET.solid]: 'JSX.Element',
  [PORT_TARGET.svelte]: 'Snippet',
  [PORT_TARGET.angular]: 'TemplateRef<unknown>',
};

const FORMS: [string, string[]][] = [
  [
    'a named import',
    [
      "import { ReactElement, ReactNode } from 'react';",
      'export type IRenderers = { renderLoading?: () => ReactElement; label?: ReactNode };',
    ],
  ],
  [
    'a type import',
    [
      "import type { ReactElement, ReactNode } from 'react';",
      'export type IRenderers = { renderLoading?: () => ReactElement; label?: ReactNode };',
    ],
  ],
  [
    'a namespace',
    [
      "import type * as React from 'react';",
      'export type IRenderers = { renderLoading?: () => React.ReactElement; label?: React.ReactNode };',
    ],
  ],
];

describe.each(FORMS)('%s of React elements in a type', (title, lines) => {
  it.each(TARGETS)('is written as the element of %s and passes tsc', target => {
    const name = `element-types-${title.replace(/ /g, '-')}-${target}`;
    const ported = portSource(name, { 'index.ts': lines.join('\n') }, target);
    const text = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');

    expect(statusOf(ported, 'IRenderers')).toBe('ported');
    expect(text).toContain(`() => ${ELEMENT[target]}`);
    if (target === PORT_TARGET.vueSfc || target === PORT_TARGET.vueTsx) {
      expect(text).toContain('label?: VNodeChild');
    }
    expect(text).not.toContain("from 'react'");
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const COMPONENT_TYPE_FIXTURE = {
  'index.ts': [
    "import type * as React from 'react';",
    "import type { RefAttributes } from 'react';",
    "import type { Text, TextProps } from 'react-native';",
    'export type IRefProps = RefAttributes<Text>;',
    'export type ILocal<Text> = RefAttributes<Text>;',
    'export type IconComponent<Name extends string> = React.FC<',
    '  TextProps & { name: Name } & React.RefAttributes<Text>',
    '> & { getImageSource: (name: Name) => string };',
    'export type PlainIcon = React.FC<{ name: string }>;',
    'export type PlainFn = React.FunctionComponent<{ label: string }>;',
  ].join('\n'),
};

describe.each(TARGETS)('component types in a %s module', target => {
  const ported = portSource(
    `fc-types-${target}`,
    COMPONENT_TYPE_FIXTURE,
    target,
  );

  it('ports plain React function component aliases and passes tsc', () => {
    const text = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');

    expect(statusOf(ported, 'PlainIcon')).toBe('ported');
    expect(statusOf(ported, 'PlainFn')).toBe('ported');
    expect(text).not.toContain("from 'react'");
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

it.each(TARGETS.filter(target => target !== PORT_TARGET.solid))(
  'refuses a public ref contract on %s until the target has a type for it',
  target => {
    const port = portSource(
      `fc-ref-refusal-${target}`,
      COMPONENT_TYPE_FIXTURE,
      target,
    );
    const reason =
      'React RefAttributes in a module type has no target ref contract';
    expect(statusOf(port, 'IconComponent')).toBe(reason);
    expect(statusOf(port, 'IRefProps')).toBe(reason);
  },
);

it.each(TARGETS.filter(target => target !== PORT_TARGET.solid))(
  'keeps an explicit host ref on %s',
  target => {
    const port = portSource(
      `named-text-ref-${target}`,
      {
        'index.ts': `
    import type { FC, Ref as Handle, RefAttributes } from 'react';
    import type { Text as Label } from 'react-native';
    export type Props = { innerRef?: Handle<Label> } & RefAttributes<Label>;
    export type Caption = FC<RefAttributes<Label> & { innerRef?: Handle<Label> }>;
    export type Other = { innerRef?: Handle<number> } & RefAttributes<Label>;
  `,
      },
      target,
    );
    expect(statusOf(port, 'Props')).toBe('ported');
    expect(statusOf(port, 'Caption')).toBe('ported');
    expect(statusOf(port, 'Other')).toBe(
      'React RefAttributes in a module type has no target ref contract',
    );
    writeFileSync(
      join(port.outDir, 'consumer.ts'),
      `
    import type { Props } from './index';
    export const props: Props = { innerRef: node => { node?.focus(); } };
    export const object: Props = { innerRef: { current: null } };
  `,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    expect(readFileSync(join(port.outDir, port.entryOut), 'utf8')).toContain(
      'IHostInstance',
    );
  },
);

it('refuses a Solid ref type parameter that shadows the native Text import', () => {
  const port = portSource(
    'solid-ref-shadowed-text',
    COMPONENT_TYPE_FIXTURE,
    PORT_TARGET.solid,
  );

  expect(statusOf(port, 'ILocal')).toBe(
    'React RefAttributes in a module type has no target ref contract',
  );
  expect(statusOf(port, 'IRefProps')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('refuses an opaque ref on a Solid component without a known instance', () => {
  const port = portSource(
    'solid-opaque-component-ref',
    {
      'index.ts': [
        "import type * as React from 'react';",
        'export type Handler<T> = React.ComponentType<T & React.RefAttributes<any>>;',
      ].join('\n'),
    },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'Handler')).toBe(
    'React RefAttributes in a module type has no target ref contract',
  );
});

it('keeps a Solid type parameter named RefAttributes', () => {
  const target = PORT_TARGET.solid;
  const port = portSource(
    'solid-shadowed-ref-attributes',
    {
      'index.ts': [
        "import type { RefAttributes } from 'react';",
        'export type ILocal<RefAttributes> = { value: RefAttributes };',
      ].join('\n'),
    },
    target,
  );

  expect(statusOf(port, 'ILocal')).toBe('ported');
  const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(text).toContain('value: RefAttributes;');
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('keeps infer bindings in their conditional branches in a Solid port', () => {
  const target = PORT_TARGET.solid;
  const port = portSource(
    'solid-inferred-ref-attributes',
    {
      'index.ts': [
        "import type { RefAttributes } from 'react';",
        "import type { Text } from 'react-native';",
        'export type ILocal<T> = T extends infer RefAttributes ? { value: RefAttributes } : never;',
        'export type IBranch<T> = T extends infer RefAttributes ? RefAttributes : RefAttributes<Text>;',
        'export type INested<Outer, Inner> = Outer extends (Inner extends infer RefAttributes ? RefAttributes : never)',
        '  ? RefAttributes<Text> : never;',
      ].join('\n'),
    },
    target,
  );

  expect(statusOf(port, 'ILocal')).toBe('ported');
  expect(statusOf(port, 'IBranch')).toBe('ported');
  expect(statusOf(port, 'INested')).toBe('ported');
  const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(text).toContain('T extends infer RefAttributes ?');
  expect(text).toContain('value: RefAttributes;');
  expect(text).not.toContain('RefAttributes<Text>');
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('keeps a mapped type key named RefAttributes in a Solid port', () => {
  const target = PORT_TARGET.solid;
  const port = portSource(
    'solid-mapped-ref-attributes',
    {
      'index.ts': [
        "import type { RefAttributes } from 'react';",
        "export type ILocal = { [RefAttributes in 'a']: RefAttributes };",
      ].join('\n'),
    },
    target,
  );

  expect(statusOf(port, 'ILocal')).toBe('ported');
  const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(text).toContain("[RefAttributes in 'a']: RefAttributes");
  expect(text).not.toMatch(/from ['"]react['"]/);
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('keeps a property named React without retaining the unused import in Solid', () => {
  const target = PORT_TARGET.solid;
  const port = portSource(
    'solid-react-property-key',
    {
      'index.ts':
        "import type React from 'react';\nexport const value = { React: 1 };",
    },
    target,
  );

  expect(statusOf(port, 'value')).toBe('ported');
  const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(text).toContain('React: 1');
  expect(text).not.toMatch(/from ['"]react['"]/);
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('keeps a JSX parameter while removing its shadowed import in a React port', () => {
  const target = PORT_TARGET.react;
  const port = portSource(
    'react-shadowed-jsx-tag',
    {
      'index.tsx': [
        "import type { ComponentType } from 'react';",
        "import { Badge } from './badge';",
        'export function render(Badge: ComponentType) { return <Badge />; }',
      ].join('\n'),
      'badge.tsx': 'export function Badge() { return null; }',
    },
    target,
  );

  expect(statusOf(port, 'render')).toBe('ported');
  const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(text).toContain('render(Badge: ComponentType)');
  expect(text).toContain('<Badge />');
  expect(text).not.toMatch(/from ['"]\.\/badge['"]/);
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('keeps an intrinsic JSX tag without its same-named import in a React port', () => {
  const target = PORT_TARGET.react;
  const port = portSource(
    'react-intrinsic-jsx-import',
    {
      'index.tsx':
        "import { view } from './badge';\nexport const render = () => <view />;",
      'badge.ts': 'export const view = 1;',
    },
    target,
  );

  expect(statusOf(port, 'render')).toBe('ported');
  const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(text).toContain('<view />');
  expect(text).not.toMatch(/from ['"]\.\/badge['"]/);
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('keeps a local class type that shadows the ReactElement import in Solid', () => {
  const target = PORT_TARGET.solid;
  const port = portSource(
    'solid-shadowed-element-class',
    {
      'index.ts': [
        "import type { ReactElement } from 'react';",
        'export function readMarker() {',
        '  class ReactElement { marker = 1; }',
        '  const item: ReactElement = new ReactElement();',
        '  return item.marker;',
        '}',
      ].join('\n'),
    },
    target,
  );

  expect(statusOf(port, 'readMarker')).toBe('ported');
  const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');
  expect(text).toContain('item: ReactElement = new ReactElement()');
  expect(text).not.toMatch(/from ['"]react['"]/);
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});

it('accepts Solid host refs in the exported IconComponent type', () => {
  const target = PORT_TARGET.solid;
  const port = portSource(
    'icon-component-solid-consumer',
    COMPONENT_TYPE_FIXTURE,
    target,
  );
  const props =
    "import type { IconComponent } from './index';\ntype IProps = Parameters<IconComponent<'star'>>[0];";
  writeFileSync(
    join(port.outDir, 'consumer.ts'),
    [
      props,
      "import type { IHostInstance } from '@symbiote-native/solid';",
      "export function withRef(ref: IHostInstance): IProps { return { name: 'star', ref }; }",
      "export const withCallback: IProps = { name: 'star', ref: (node: IHostInstance) => node.focus() };",
    ].join('\n'),
  );

  expect(statusOf(port, 'IconComponent')).toBe('ported');
  expect(statusOf(port, 'IRefProps')).toBe('ported');
  expect(typecheckPort(port.outDir, target)).toEqual([]);

  writeFileSync(
    join(port.outDir, 'invalid-ref.ts'),
    [props, "export const badRef: IProps = { name: 'star', ref: 123 };"].join(
      '\n',
    ),
  );
  expect(typecheckPort(port.outDir, target)).toEqual([
    "invalid-ref.ts: Type 'number' is not assignable to type 'Ref<ISymbioteNode> | undefined'.",
  ]);
});

it.each([PORT_TARGET.solid, PORT_TARGET.svelte, PORT_TARGET.angular])(
  'ports element types passed to an ordinary toArray method on %s',
  target => {
    const files = {
      'index.ts': [
        "import React from 'react';",
        'const local = { toArray<T>(): T[] { return []; } };',
        'export const items = local.toArray<React.ReactElement>();',
      ].join('\n'),
    };
    const port = portSource(`local-to-array-${target}`, files, target);
    const text = readFileSync(join(port.outDir, port.entryOut), 'utf8');

    expect(statusOf(port, 'items')).toBe('ported');
    expect(text).toContain(`local.toArray<${ELEMENT[target]}`);
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.solid, PORT_TARGET.svelte, PORT_TARGET.angular])(
  'runs the local Children.toArray when a parameter shadows the React import on %s',
  async target => {
    const files = {
      'index.ts': [
        "import React, { Children } from 'react';",
        'export const emptyCount = Children.count(null) + React.Children.count(null);',
        'export function readLocal(Children: { toArray: () => string }) {',
        '  return Children.toArray();',
        '}',
        'export function readTyped(Children: { toArray<T = number>(): T[] }): string[] {',
        '  return Children.toArray<string>();',
        '}',
        'export function readNamespace(React: { Children: { toArray: () => string } }) {',
        '  return React.Children.toArray();',
        '}',
      ].join('\n'),
    };
    const port = portSource(`shadowed-to-array-${target}`, files, target);
    type IReader = { toArray: () => string };
    const generated: {
      readLocal: (reader: IReader) => string;
      readNamespace: (namespace: { Children: IReader }) => string;
      emptyCount: number;
    } = await import(/* @vite-ignore */ join(port.outDir, port.entryOut));
    const reader = { toArray: () => 'local result' };

    expect(generated.readLocal(reader)).toBe('local result');
    expect(generated.readNamespace({ Children: reader })).toBe('local result');
    expect(generated.emptyCount).toBe(0);
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
