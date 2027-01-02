// A svelte component keeps the types its script needs and imports the ones it names
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const TYPES = 'export type Payload = { id: number };';

it('keeps array callback types when a Vue component only forwards the rest', () => {
  const port = portSource(
    'typed-forwarded-rest',
    {
      'index.tsx': `
    import { View } from 'react-native';
    type FiltersProps = { filters?: { label: string }[]; testID?: string };
    export function Filters({ filters = [], ...rest }: FiltersProps) {
      const label = filters.map(filter => filter.label).join(',');
      return <View {...rest} accessibilityLabel={label} />;
    }
  `,
    },
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(port, 'Filters')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
});

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'resolves default components through their module in %s',
  target => {
    const port = portSource(
      `default-component-${target}`,
      {
        'index.tsx': `import Panel from './fallback'; export function Parent() { return <Panel />; }`,
        'fallback.tsx': `import { View } from 'react-native'; export default function Empty() { return <View />; }`,
      },
      target,
    );
    const extension = target === PORT_TARGET.svelte ? 'svelte' : 'vue';
    expect(
      readFileSync(join(port.outDir, `Parent.${extension}`), 'utf8'),
    ).toContain("import Panel from './fallback'");
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

const BOX = [
  "import { Pressable } from 'react-native';",
  "import type { Payload } from './types';",
  "type Mode = 'a' | 'b';",
  'export function Box() {',
  '  const take = (payload: Payload, mode: Mode, count: number): void => {',
  '    console.warn(payload.id, mode, count);',
  '  };',
  "  return <Pressable onPress={() => take({ id: 1 }, 'a', 2)} />;",
  '}',
].join('\n');

const CARD = [
  "import { Text } from 'react-native';",
  'type IProps = { title: string; count?: number };',
  'export function Card({ title, count = 1 }: IProps) {',
  '  return <Text>{title.repeat(count)}</Text>;',
  '}',
].join('\n');

const WRONG_CALLER = [
  '<script lang="ts">',
  "  import Card from './Card.svelte';",
  '</script>',
  '<Card title={1} />',
].join('\n');

describe('the props type of a component, in a svelte port', () => {
  const ported = (name: string) =>
    portSource(name, { 'index.tsx': CARD }, PORT_TARGET.svelte);

  it('types `$props()`, so the port passes the type check', () => {
    const port = ported('typed-props');

    expect(readFileSync(join(port.outDir, 'Card.svelte'), 'utf8')).toContain(
      '}: IProps = $props();',
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('accepts an absent slot as the value of a required ReactNode field', () => {
    const port = portSource(
      'svelte-empty-slot',
      {
        'index.ts': `
      import type { ReactNode } from 'react';
      type IOptions = { children: ReactNode };
      export function options(children?: ReactNode): IOptions {
        return { children };
      }
    `,
      },
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('keeps an imported readonly fallback without widening the input prop', () => {
    const source = `
      import { forwardRef } from 'react';
      import { Text } from 'react-native';
      import { fallback } from './defaults';
      type IProps = { names?: string[] };
      export const Label = forwardRef<unknown, IProps>(({ names = fallback }) => (
        <Text>{names.join(',')}</Text>
      ));`;
    const port = portSource(
      'typed-props-readonly-fallback',
      {
        'index.tsx': source,
        'defaults.ts': "export const fallback = ['auto'] as const;",
      },
      PORT_TARGET.svelte,
    );

    expect(statusOf(port, 'Label')).toBe('ported');
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
    writeFileSync(
      join(port.outDir, 'Caller.svelte'),
      `
      <script lang="ts">
        import Label from './Label.svelte';
        import { fallback } from './defaults';
      </script>
      <Label names={fallback} />`,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([
      "Caller.svelte: The type 'readonly [\"auto\"]' is 'readonly' and cannot be assigned to the mutable type 'string[]'.",
    ]);
  });

  it('refuses a caller that passes the wrong value', () => {
    const port = ported('typed-props-caller');
    writeFileSync(join(port.outDir, 'Caller.svelte'), WRONG_CALLER);

    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([
      "Caller.svelte: Type 'number' is not assignable to type 'string'.",
    ]);
  });
});

const FRAME = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export type IFrameProps = { children?: React.ReactNode };',
  'export function Frame({ children }: IFrameProps) {',
  '  return <View>{children}</View>;',
  '}',
].join('\n');

describe('a `children` member of a props type, in a svelte port', () => {
  it('stays, as the snippet `$props()` hands the component', () => {
    const port = portSource(
      'typed-children',
      { 'index.tsx': FRAME },
      PORT_TARGET.svelte,
    );

    expect(readFileSync(join(port.outDir, 'index.ts'), 'utf8')).toContain(
      'children?: Snippet;',
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });
});

const SHELL = [
  "import { View } from 'react-native';",
  'type IShellProps = { title: string; testID?: string };',
  'export function Shell({ title, ...rest }: IShellProps) {',
  '  return <View accessibilityLabel={title} {...rest} />;',
  '}',
].join('\n');

describe('a slot a svelte port takes out of the rest', () => {
  it('is typed beside the props type that never named it', () => {
    const port = portSource(
      'typed-rest-slot',
      { 'index.tsx': SHELL },
      PORT_TARGET.svelte,
    );

    expect(readFileSync(join(port.outDir, 'Shell.svelte'), 'utf8')).toContain(
      'children',
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });
});

describe('types written in a component, in a svelte port', () => {
  const ported = () =>
    portSource(
      'typed-script',
      { 'index.tsx': BOX, 'types.ts': TYPES },
      PORT_TARGET.svelte,
    );

  it('stay on the script and pass the type check', () => {
    const port = ported();

    expect(statusOf(port, 'Box')).toBe('ported');
    expect(readFileSync(join(port.outDir, 'Box.svelte'), 'utf8')).toContain(
      '(payload: Payload, mode: Mode, count: number)',
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('come in as type imports, which leave nothing to load at run time', () => {
    const component = readFileSync(join(ported().outDir, 'Box.svelte'), 'utf8');

    expect(component).toContain("import type { Payload } from './types';");
    expect(component).toContain("import type { Mode } from './index';");
  });
});

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'updates nullable state in a %s script',
  target => {
    const files = {
      'index.tsx': [
        "import { useState } from 'react';",
        "import { Pressable } from 'react-native';",
        'export function Box() {',
        '  const [label, setLabel] = useState<string | null>(null);',
        "  const onPress = () => setLabel('ready');",
        '  return <Pressable accessibilityLabel={label ?? undefined} onPress={onPress} />;',
        '}',
      ].join('\n'),
    };
    const port = portSource(`typed-nullable-state-${target}`, files, target);

    expect(statusOf(port, 'Box')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
