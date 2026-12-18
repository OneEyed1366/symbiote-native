// A member hung on a component (`Bar.reset = reset`) has no place on a file that is the component
import { readFileSync, readdirSync } from 'node:fs';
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

const BAR = [
  "import { useEffect } from 'react';",
  'declare function start(): void;',
  'export function reset(): void {}',
  'function setLevel(level: number): void {}',
  'export function Bar(): null {',
  '  useEffect(() => start(), []);',
  '  return null;',
  '}',
  'Bar.reset = reset;',
  'Bar.setLevel = setLevel;',
].join('\n');

const ROW = [
  "import { Text } from 'react-native';",
  'export default function Row() { return <Text>row</Text>; }',
].join('\n');

const HUNG_COMPONENTS = [
  "import * as React from 'react';",
  "import { Text, View } from 'react-native';",
  "import Row from './Row';",
  'class Item extends React.Component {',
  '  render() { return <Text>item</Text>; }',
  '}',
  'export class List extends React.Component {',
  '  static Item: typeof Item = Item;',
  '  render() { return <View />; }',
  '}',
  'export function Bare() { return <View />; }',
  'Bare.Row = Row;',
].join('\n');

it.each(TARGETS)(
  'exposes the static child through the public entry in %s',
  target => {
    const port = portSource(
      `static-entry-${target}`,
      {
        'index.ts': "export { default as Menu } from './Menu';",
        'Menu.tsx': `
      import * as React from 'react';
      import { View } from 'react-native';
      class MenuItem extends React.Component<{ label: string }> {
        render(): React.ReactNode { throw null; }
      }
      export default class Menu extends React.Component {
        static Item = MenuItem;
        render() { return <View />; }
      }
    `,
      },
      target,
    );
    const entry = readFileSync(join(port.outDir, port.entryOut), 'utf8');
    expect(entry).toMatch(
      /export\s*\{[^}]*\bMenuItem\b[^}]*\}\s*from ['"]\.\/Menu['"]/,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(TARGETS)(
  'exports the same static child from a fallback and an iOS implementation in %s',
  target => {
    const menu = `
    import { View } from 'react-native';
    function Menu() { return <View />; }
  `;
    const port = portSource(
      `static-platform-${target}`,
      {
        'index.ts': "export { default as Menu } from './Menu';",
        'Empty.tsx': 'export default function Empty() { return null; }',
        'Menu.tsx': `${menu} import Empty from './Empty'; Menu.Item = Empty; export default Menu;`,
        'Menu.ios.tsx': `${menu} function MenuItem() { return <View />; } Menu.Item = MenuItem; export default Menu;`,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status !== 'ported')).toEqual([]);
    const entry = readFileSync(join(port.outDir, port.entryOut), 'utf8');
    expect(entry).toContain('MenuItem');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    expect(typecheckPort(port.outDir, target, {}, { platform: 'ios' })).toEqual(
      [],
    );
  },
);

const DRAWING_TARGETS = TARGETS.filter(each => each !== PORT_TARGET.angular);

describe.each(DRAWING_TARGETS)(
  'a component hung on another, in the port to %s',
  target => {
    it('is exported by name, whether a class static or an assignment held it', () => {
      const files = { 'Row.tsx': ROW, 'index.tsx': HUNG_COMPONENTS };
      const ported = portSource(`statics-components-${target}`, files, target);

      const refused = ported.entries.filter(entry => entry.status !== 'ported');
      const entryFile = readdirSync(ported.outDir).find(name =>
        name.startsWith('index.'),
      );
      const index = readFileSync(
        join(ported.outDir, entryFile ?? 'index.ts'),
        'utf8',
      );

      expect(refused).toEqual([]);
      expect(index).toMatch(/export .*\bItem\b/);
      expect(index).toMatch(/export .*\bRow\b/);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

describe.each(TARGETS)(
  'a function hung on a component, in the port to %s',
  target => {
    const ported = portSource(`statics-${target}`, { 'index.ts': BAR }, target);
    // A JSX target writes the module as `index.tsx`
    const entry = readdirSync(ported.outDir).find(name =>
      name.startsWith('index.'),
    );
    const code = readFileSync(join(ported.outDir, entry ?? 'index.ts'), 'utf8');

    it('leaves the module with no member assigned to a name that is gone', () => {
      expect(statusOf(ported, 'Bar')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    // `Bar.setLevel` was the only way to reach a function the module did not export
    it('exports the function the member stood for', () => {
      expect(code).toMatch(/export (async )?function setLevel/);
    });
  },
);
