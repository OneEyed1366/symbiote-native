import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';
import { typecheckPort } from '../oracle/typecheck';

const FILES = {
  'specs/DetectorNativeComponent.ts': [
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    "import type { ViewProps } from 'react-native';",
    'export interface NativeProps extends ViewProps {}',
    "export default codegenNativeComponent<NativeProps>('RNGestureDetector');",
  ].join('\n'),
  'HostDetector.tsx': [
    "import DetectorNativeComponent from './specs/DetectorNativeComponent';",
    "export type { NativeProps as HostDetectorProps } from './specs/DetectorNativeComponent';",
    'const HostDetector = DetectorNativeComponent;',
    'export default HostDetector;',
  ].join('\n'),
  'common.ts': [
    "import { Animated } from 'react-native';",
    "import HostDetector from './HostDetector';",
    'export const AnimatedNativeDetector = Animated.createAnimatedComponent(HostDetector);',
  ].join('\n'),
  'buttons.tsx': [
    "import * as React from 'react';",
    "import { Animated, View } from 'react-native';",
    'class InnerBaseButton extends React.Component<{ testID?: string }> {',
    '  render() {',
    '    return <View testID={this.props.testID} />;',
    '  }',
    '}',
    'export const AnimatedInnerBaseButton =',
    '  Animated.createAnimatedComponent<typeof InnerBaseButton>(InnerBaseButton);',
    'export const BaseButton = ({ testID }: { testID?: string }) => (',
    '  <View testID={testID} />',
    ');',
    'export const AnimatedBaseButton = Animated.createAnimatedComponent(BaseButton);',
  ].join('\n'),
  'helper.ts': [
    'const notAComponent = { ok: true };',
    'export default notAComponent;',
  ].join('\n'),
  'guard.ts': [
    "import { Animated } from 'react-native';",
    "import helper from './helper';",
    'export const Kept = Animated.createAnimatedComponent(helper);',
  ].join('\n'),
  'index.ts': [
    "export { AnimatedNativeDetector } from './common';",
    "export { AnimatedInnerBaseButton, AnimatedBaseButton, BaseButton } from './buttons';",
    "export { Kept } from './guard';",
  ].join('\n'),
};

it('types a class wrapper returned by a dynamically loaded animated factory as a Svelte component', () => {
  const port = portSource(
    'svelte-animated-class-return',
    {
      'factory.ts': `
      import type { ComponentType, ComponentClass } from 'react';
      export type Package = { createAnimatedComponent<P extends object>(component: ComponentType<P>): ComponentClass<P> };
      let animated: Package | undefined;
      try { animated = require('react-native-reanimated') as Package; } catch { animated = undefined; }
      export { animated };
    `,
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import { animated } from './factory';
      export class Wrap extends React.Component<{ label: string }> {
        render() { return <View testID={this.props.label} />; }
      }
      const AnimatedWrap = animated?.createAnimatedComponent(Wrap) ?? Wrap;
      export function App() { return <AnimatedWrap label="ok" />; }
    `,
    },
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  const factory = readFileSync(join(port.outDir, 'factory.ts'), 'utf8');
  expect(factory).toContain('@symbiote-native/reanimated/svelte');
});

describe('Animated.createAnimatedComponent in a svelte port', () => {
  it('unwraps local components (class with type arg and function) and default-imported native specs', () => {
    const ported = portSource(
      'svelte-animated-component',
      FILES,
      PORT_TARGET.svelte,
    );

    const common = readFileSync(join(ported.outDir, 'common.ts'), 'utf8');
    expect(common).not.toContain('createAnimatedComponent');
    expect(common).toContain(
      'export const AnimatedNativeDetector = HostDetector;',
    );

    const buttons = readFileSync(join(ported.outDir, 'buttons.ts'), 'utf8');
    expect(buttons).not.toContain('createAnimatedComponent');
    expect(buttons).toContain(
      'export const AnimatedInnerBaseButton = InnerBaseButton;',
    );
    expect(buttons).toContain('export const AnimatedBaseButton = BaseButton;');

    const guard = readFileSync(join(ported.outDir, 'guard.ts'), 'utf8');
    expect(guard).toContain('Animated.createAnimatedComponent(helper)');
  });
});
