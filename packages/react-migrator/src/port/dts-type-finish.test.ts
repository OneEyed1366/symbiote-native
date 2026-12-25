import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';
import type { IPortTarget } from './targets';

const ALL_TARGETS = Object.values(PORT_TARGET);

const ANIMATABLE_DTS = [
  "import type { ComponentType } from 'react';",
  "import type { ViewProps } from 'react-native';",
  'export declare const View: ComponentType<ViewProps>;',
  'export declare function createAnimation(animation: object): object;',
  'export declare function registerAnimation(name: string, animation: object): void;',
].join('\n');

function animatablePaths(outDir: string): Record<string, string[]> {
  const stub = join(outDir, 'animatable-stub.d.ts');
  writeFileSync(stub, ANIMATABLE_DTS);
  return { 'react-native-animatable': [stub] };
}

function modalLikeFiles(): Record<string, string> {
  return {
    'index.js':
      "export { Sheet } from './sheet';\nexport { formatName } from './utils';",
    'sheet.js': [
      "import * as React from 'react';",
      "import { View } from 'react-native';",
      "import * as animatable from 'react-native-animatable';",
      'const defaultProps = {',
      '  isVisible: false,',
      '  backdropOpacity: 0.5,',
      '  onModalShow: () => null,',
      '};',
      'export class Sheet extends React.Component {',
      '  static defaultProps = defaultProps;',
      '  state = { pan: null };',
      '  backHandler = null;',
      '  makeBackdrop = () => <View style={{ opacity: this.props.backdropOpacity }} />;',
      '  open() {',
      '    this.setState({ isVisible: true }, () => {',
      '      this.props.onModalShow();',
      '    });',
      '  }',
      '  render() {',
      '    // @ts-expect-error upstream expects this',
      '    const pan = this.state.pan;',
      '    if (pan) pan.setValue(0);',
      '    return <animatable.View>{this.makeBackdrop()}{this.props.children}</animatable.View>;',
      '  }',
      '  extra() {',
      '    if (this.props.onSwipe) return this.props.onSwipe();',
      '    return <animatable.View />;',
      '  }',
      '}',
    ].join('\n'),
    'sheet.d.ts': [
      "import * as React from 'react';",
      'type OrNull<T> = T | null;',
      'export type SheetProps = {',
      '  children?: React.ReactNode;',
      '  backdropOpacity?: number;',
      '  onModalShow?: () => void;',
      '} & typeof defaultProps;',
      'declare const defaultProps: {',
      '  isVisible: boolean;',
      '  backdropOpacity: number;',
      '  onModalShow: () => void;',
      '};',
      'interface State {',
      '  pan: OrNull<{ setValue(v: number): void }>;',
      '  isVisible: boolean;',
      '}',
      'export class Sheet extends React.Component<SheetProps, State> {',
      '  state: State;',
      '  backHandler: OrNull<{ remove(): void }>;',
      '  makeBackdrop: () => React.ReactNode;',
      '  open(): void;',
      '  extra(): React.ReactNode;',
      '  render(): React.ReactNode;',
      '}',
    ].join('\n'),
    'utils.js': [
      "import * as animatable from 'react-native-animatable';",
      'const makeAnimation = name => {',
      '  const anim = animatable.createAnimation({ name });',
      '  return anim;',
      '};',
      'export const registerAll = list => {',
      '  let updatedAnimationIn;',
      '  for (let key in list) {',
      '    updatedAnimationIn = list[key];',
      '    animatable.registerAnimation(key, makeAnimation(updatedAnimationIn));',
      '  }',
      '};',
      'export const formatName = name => makeAnimation(name);',
    ].join('\n'),
    'utils.d.ts': [
      'export declare const formatName: (name: string) => object;',
    ].join('\n'),
  };
}

describe('sibling .d.ts finishing passes', () => {
  it.each(ALL_TARGETS)(
    'inlines typeof defaultProps, widens deprecated props, relaxes expect-error and types null fields in %s',
    (target: IPortTarget) => {
      const ported = portSource(
        `dts-finish-modal-${target}`,
        modalLikeFiles(),
        target,
      );
      expect(statusOf(ported, 'Sheet')).not.toMatch(/refused/);
      expect(
        typecheckPort(ported.outDir, target, animatablePaths(ported.outDir)),
      ).toEqual([]);
    },
  );

  it('loosens React.createElement props objects from dts-merged JS on react', () => {
    const ported = portSource(
      'dts-finish-create-element-react',
      {
        'index.js': [
          "import * as React from 'react';",
          'const Inner = props => React.createElement("span", null, props.title);',
          'export const Wrapper = props => React.createElement(Inner, { title: props.title, extra: 1 });',
        ].join('\n'),
        'index.d.ts': [
          "import type { ReactNode } from 'react';",
          'export declare function Wrapper(props: { title?: string }): ReactNode;',
        ].join('\n'),
      },
      PORT_TARGET.react,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });
});
