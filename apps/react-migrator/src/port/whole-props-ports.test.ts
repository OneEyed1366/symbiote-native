// A component that takes `props` whole ports as its destructured form does
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const component = (...body: string[]): string =>
  [
    "import * as React from 'react';",
    "import { Text, View } from 'react-native';",
    'export type IProps = { title: string; label?: string; children?: React.ReactNode };',
    'export function Card(props: IProps) {',
    ...body,
    '}',
  ].join('\n');

const READ_BY_NAME = component(
  "  const { label = 'none' } = props;",
  '  const title = props.title.toUpperCase();',
  '  return (',
  '    <View accessibilityLabel={label}>',
  '      <Text>{title}</Text>',
  '      {props.children}',
  '    </View>',
  '  );',
);

const PASSED_ON = component(
  '  JSON.stringify(props);',
  '  return <Text>{props.title}</Text>;',
);

const DYNAMIC_KEY = component(
  "  const key: 'title' = 'title';",
  '  return <Text>{props[key]}</Text>;',
);

// A class reads `this.props` both ways in one render
const CLASS_BOTH_WAYS = [
  "import * as React from 'react';",
  "import { Text, View } from 'react-native';",
  'export type IProps = { title: string; label?: string };',
  'export class Card extends React.Component<IProps> {',
  '  render() {',
  '    const { label } = this.props;',
  '    return (',
  '      <View accessibilityLabel={label}>',
  '        <Text>{this.props.title}</Text>',
  '      </View>',
  '    );',
  '  }',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)('props taken whole in a %s port', target => {
  it('port when each is read by name', () => {
    const ported = portSource(
      `whole-props-${target}`,
      { 'index.tsx': READ_BY_NAME },
      target,
    );

    expect(statusOf(ported, 'Card')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('leave no `this` of a class that took them apart and read one by name', () => {
    const files = { 'index.tsx': CLASS_BOTH_WAYS };
    const ported = portSource(`whole-props-class-${target}`, files, target);

    expect(statusOf(ported, 'Card')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('port when passed whole alongside a named read', () => {
    const ported = portSource(
      `whole-props-passed-${target}`,
      { 'index.tsx': PASSED_ON },
      target,
    );

    expect(statusOf(ported, 'Card')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('are refused when indexed dynamically', () => {
    const ported = portSource(
      `whole-props-dynamic-${target}`,
      { 'index.tsx': DYNAMIC_KEY },
      target,
    );

    expect(statusOf(ported, 'Card')).toBe(
      'props taken whole, not destructured',
    );
  });
});
