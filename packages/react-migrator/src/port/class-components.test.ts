// A class component that only renders is a function component; other members are refused by name
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// Angular renders only a native root yet, so a component of its own stays out of this table
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

const HEAD = [
  "import * as React from 'react';",
  "import { Text, View } from 'react-native';",
  'export type ICardProps = { title: string; children?: React.ReactNode };',
];

const RENDER_ONLY = [
  ...HEAD,
  'export class Card extends React.Component<ICardProps> {',
  '  render(): React.ReactNode {',
  '    return (',
  '      <View>',
  '        <Text>{this.props.title}</Text>',
  '        {this.props.children}',
  '      </View>',
  '    );',
  '  }',
  '}',
];

const WITH_STATE = [
  ...HEAD,
  'export class Card extends React.Component<ICardProps, { open: boolean }> {',
  '  state = { open: false };',
  '  render(): React.ReactNode {',
  '    return <View />;',
  '  }',
  '}',
];

const WITH_LIFECYCLE = [
  ...HEAD,
  'export class Card extends React.Component<ICardProps> {',
  '  componentDidMount(): void {}',
  '  render(): React.ReactNode {',
  '    return <View />;',
  '  }',
  '}',
];

const THIS_ESCAPES = [
  ...HEAD,
  'export class Card extends React.Component<ICardProps> {',
  '  render(): React.ReactNode {',
  '    return <View accessibilityLabel={String(this)} />;',
  '  }',
  '}',
];

function portedCard(
  name: string,
  lines: string[],
  target: (typeof TARGETS)[number],
) {
  return portSource(name, { 'index.tsx': lines.join('\n') }, target);
}

describe('a class component that only renders', () => {
  it.each(TARGETS)('is ported to %s as a function and passes tsc', target => {
    const ported = portedCard(
      `class-render-only-${target}`,
      RENDER_ONLY,
      target,
    );

    expect(statusOf(ported, 'Card')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  // A name for React devtools and nothing else, the same as the `X.displayName = 'X'` block
  it.each(TARGETS)(
    'is ported to %s without its static `displayName`',
    target => {
      const named = RENDER_ONLY.flatMap(line =>
        line.startsWith('export class')
          ? [line, "  static displayName = 'Card';"]
          : [line],
      );
      const ported = portedCard(`class-display-name-${target}`, named, target);

      expect(statusOf(ported, 'Card')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
});

describe('a class component that holds more than a render', () => {
  // No function takes the place of either, so the class stays; `class-inheritance` runs it
  it.each([
    ['state', WITH_STATE, 'state'],
    ['a lifecycle method', WITH_LIFECYCLE, 'componentDidMount'],
  ])('stays a class for its %s and passes tsc', (_title, lines, member) => {
    const ported = portedCard(
      `class-members-${member}`,
      lines,
      PORT_TARGET.vueSfc,
    );

    expect(statusOf(ported, 'Card')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('is refused for a lifecycle method no runtime tells it, named', () => {
    const lines = WITH_LIFECYCLE.map(line =>
      line.replace('componentDidMount', 'componentDidCatch'),
    );
    const ported = portedCard('class-members-catch', lines, PORT_TARGET.vueSfc);

    expect(statusOf(ported, 'Card')).toContain('componentDidCatch');
  });

  it('is refused when `this` is read other than as its props', () => {
    const ported = portedCard(
      'class-this-escapes',
      THIS_ESCAPES,
      PORT_TARGET.vueSfc,
    );

    expect(statusOf(ported, 'Card')).toContain('this');
  });
});
