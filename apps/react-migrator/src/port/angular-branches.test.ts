// An early return, then a framed or a bare native view, ported to Angular and mounted
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
  payloadOf,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const SPEC = [
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  "import type { ViewProps } from 'react-native';",
  'export interface NativeProps extends ViewProps {',
  '  mode?: string;',
  '}',
  "export default codegenNativeComponent<NativeProps>('RNCBox');",
].join('\n');

// The shape of a lottie view: no source draws nothing, a container style frames the view
const BRANCHED = [
  "import { View } from 'react-native';",
  "import type { StyleProp, ViewProps, ViewStyle } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  'export type BranchedProps = ViewProps & { mode?: string; isHidden?: boolean; containerStyle?: StyleProp<ViewStyle> };',
  'export function Branched({ mode, isHidden, containerStyle, ...props }: BranchedProps) {',
  '  if (isHidden) return null;',
  '  if (containerStyle) {',
  '    return (',
  '      <View style={containerStyle}>',
  '        <NativeBox {...props} mode={mode} />',
  '      </View>',
  '    );',
  '  }',
  '  return <NativeBox {...props} mode={mode} />;',
  '}',
].join('\n');

// The same shape as a class, whose drawing method the render calls inside the frame
const CLASSED = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  "import type { StyleProp, ViewStyle } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  'type ClassedProps = { mode?: string; isHidden?: boolean; containerStyle?: StyleProp<ViewStyle> };',
  'export class Classed extends React.PureComponent<ClassedProps> {',
  '  drawBox() {',
  '    return <NativeBox mode={this.props.mode} />;',
  '  }',
  '  render() {',
  '    if (this.props.isHidden) return null;',
  '    if (this.props.containerStyle) {',
  '      return <View style={this.props.containerStyle}>{this.drawBox()}</View>;',
  '    }',
  '    return this.drawBox();',
  '  }',
  '}',
].join('\n');

const ported = portSource(
  'angular-branches',
  {
    'index.ts':
      "export * from './Branched';\nexport * from './Classed';\nexport * from './GuardedBox';",
    'GuardedBox.tsx': `
      import NativeBox from './specs/NativeBox';
      export function GuardedBox({ mode: value }: { mode: string }) {
        if (value == null) {
          console.warn('missing mode', value);
          return null;
        }
        return <NativeBox mode={value} />;
      }
    `,
    'Branched.tsx': BRANCHED,
    'Classed.tsx': CLASSED,
    'specs/NativeBox.ts': SPEC,
  },
  PORT_TARGET.angular,
);
const NAMES = ['Branched', 'Classed'] as const;
const aotDir = `${ported.outDir}-aot`;
const arePorted = NAMES.every(name => statusOf(ported, name) === 'ported');
if (arePorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
vi.doMock(`${aotDir}/specs/NativeBox.js`, () => ({ default: 'RNCBox' }));
const built = arePorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : {};

const ROOT_TAG = 90_702;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const isHidden = signal(false);
const frame = signal<{ opacity: number } | undefined>(undefined);

const appOf = (name: (typeof NAMES)[number]) => {
  @Component({
    selector: `${name.toLowerCase()}-app`,
    standalone: true,
    imports: [built[name] ?? class {}],
    template: `<${name}
      mode="only"
      [isHidden]="isHidden()"
      [containerStyle]="frame()"
    />`,
  })
  class App {
    readonly isHidden = isHidden;
    readonly frame = frame;
  }
  registerComposedComponent(`${name.toLowerCase()}-app`);
  return App;
};

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const settle = async (): Promise<void> => {
  await tick();
  await tick();
};

afterEach(() => unmount(ROOT_TAG));

it('lets a dynamically mounted component handle its own missing required input', async () => {
  fabric.reset();
  const warn = vi.spyOn(console, 'warn');
  try {
    mount(ROOT_TAG, built.GuardedBox);
    await settle();
    expect(warn).toHaveBeenCalledWith('missing mode', undefined);
    expect(live.serialize(live.appRoot())).toBe('#surface');
  } finally {
    warn.mockRestore();
  }
});

describe.each(NAMES)(
  '%s: an early return and a framed or bare native view, in an angular port',
  name => {
    beforeEach(async () => {
      fabric.reset();
      isHidden.set(false);
      frame.set(undefined);
      mount(ROOT_TAG, appOf(name));
      await settle();
    });

    it('is reported as ported', () => {
      expect(statusOf(ported, name)).toBe('ported');
    });

    it('draws the bare native view without a frame', () => {
      expect(live.serialize(live.appRoot())).toBe('#surface(RNCBox)');
      expect(
        payloadOf(fabric.findAll(each => each.viewName === 'RNCBox')[0].handle)
          .mode,
      ).toBe('only');
    });

    it('wraps the native view in a host view once a container style is set', async () => {
      frame.set({ opacity: 0.5 });
      await settle();

      expect(live.serialize(live.appRoot())).toBe('#surface(RCTView(RNCBox))');
    });

    it('draws nothing while hidden', async () => {
      isHidden.set(true);
      await settle();

      expect(live.serialize(live.appRoot())).toBe('#surface');
    });
  },
);
