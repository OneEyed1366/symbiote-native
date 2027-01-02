// `Animated` is a value+namespace in react-native, but a plain value object in our adapters
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const ANIMATED_TYPES_PACKAGE = {
  'context.ts': [
    "import { Animated } from 'react-native';",
    'export type AnimatedContext = {',
    '  progress: Animated.Value;',
    '  height: Animated.AnimatedMultiplication<number>;',
    '  interp: Animated.AnimatedInterpolation<number>;',
    '};',
    'export function makeDefaultContext(): AnimatedContext {',
    '  const base = new Animated.Value(0);',
    '  return {',
    '    progress: base,',
    '    height: new Animated.Value(0),',
    '    interp: base.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }),',
    '  };',
    '}',
    'export function makeMultipliedContext(base: Animated.Value): AnimatedContext {',
    '  return {',
    '    progress: base,',
    '    height: Animated.multiply(base, -1),',
    '    interp: base.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }),',
    '  };',
    '}',
  ].join('\n'),
  'internal.ts': [
    "import { Animated } from 'react-native';",
    'export function makeAnimatedValue(',
    '  initialValue: number,',
    '  config?: Animated.AnimatedConfig,',
    '): Animated.Value {',
    '  const value: Animated.Value = new Animated.Value(initialValue, config);',
    '  return value;',
    '}',
  ].join('\n'),
  'button.tsx': [
    "import { Animated, View } from 'react-native';",
    "import type { StyleProp, ViewStyle } from 'react-native';",
    'export type BaseButtonProps = {',
    '  activeOpacity?: number;',
    '  onActiveStateChange?: (active: boolean) => void;',
    '  style?: StyleProp<ViewStyle>;',
    '};',
    'export function AnimatedButton(props: Animated.AnimatedProps<BaseButtonProps>) {',
    '  return <View style={props.style} />;',
    '}',
    'export function BorderlessButton(props: BaseButtonProps) {',
    '  const opacity = new Animated.Value(1);',
    '  return (',
    '    <AnimatedButton',
    '      activeOpacity={props.activeOpacity}',
    '      onActiveStateChange={props.onActiveStateChange}',
    '      style={[props.style, { opacity }]}',
    '    />',
    '  );',
    '}',
  ].join('\n'),
  'type-only.ts': [
    "import type { Animated as Motion } from 'react-native';",
    'export type Pair = {',
    '  scalar: Motion.Value;',
    '  vector: Motion.ValueXY;',
    '  anim: Motion.CompositeAnimation;',
    '};',
  ].join('\n'),
  'index.ts': [
    "export * from './context';",
    "export * from './internal';",
    "export * from './button';",
    "export * from './type-only';",
  ].join('\n'),
};

const ALL_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
  PORT_TARGET.react,
];

describe.each(ALL_TARGETS)('Animated namespace types in %s', target => {
  it('rewrites Animated.* type references so every target typechecks cleanly', () => {
    const ported = portSource(
      `animated-types/${target}`,
      ANIMATED_TYPES_PACKAGE,
      target,
    );

    expect(typecheckPort(ported.outDir, target)).toEqual([]);

    const typeOnly = readFileSync(join(ported.outDir, 'type-only.ts'), 'utf8');
    expect(typeOnly).not.toMatch(/["']react-native["']/);
  });
});

describe('non-native Animated namespaces', () => {
  it('leaves a foreign Animated namespace import untouched', () => {
    const ported = portSource(
      'animated-types/foreign',
      {
        'index.ts': [
          "import type { Animated } from './foreign';",
          'export type Box = { value: Animated.Value };',
        ].join('\n'),
        'foreign.ts': 'export type Animated = never;\n',
      },
      PORT_TARGET.react,
    );

    const written = readdirSync(ported.outDir)
      .filter(name => name === 'index.ts')
      .map(name => readFileSync(join(ported.outDir, name), 'utf8'))
      .join('\n');

    expect(written).toContain('Animated.Value');
    expect(written).not.toContain('@symbiote-native/engine');
  });
});
