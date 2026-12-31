// A component whose root is a host view around native views, ported to Angular and mounted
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

// The shape of an iOS picker: a styled host view holds the native one, and a second one when asked
const FRAMED = [
  "import { View } from 'react-native';",
  "import type { ViewProps } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  'export type FramedProps = ViewProps & { mode?: string; isDouble?: boolean };',
  'export function Framed({ mode, isDouble, style, ...props }: FramedProps) {',
  '  return (',
  '    <View style={style}>',
  '      <NativeBox {...props} mode={mode} />',
  '      {isDouble ? <NativeBox mode="second" /> : null}',
  '    </View>',
  '  );',
  '}',
].join('\n');

const ported = portSource(
  'angular-tree',
  {
    'index.ts': "export * from './Framed';",
    'Framed.tsx': FRAMED,
    'specs/NativeBox.ts': SPEC,
  },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Framed') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
// A codegen spec needs the TurboModule registry, which a headless run does not have
vi.doMock(`${aotDir}/specs/NativeBox.js`, () => ({ default: 'RNCBox' }));
const { Framed } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Framed: class {} };

const ROOT_TAG = 90_701;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const mode = signal('first');
const isDouble = signal(false);

@Component({
  selector: 'framed-app',
  standalone: true,
  imports: [Framed],
  template: `<Framed [mode]="mode()" [isDouble]="isDouble()" testID="frame" />`,
})
class FramedApp {
  readonly mode = mode;
  readonly isDouble = isDouble;
}
registerComposedComponent('framed-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  fabric.reset();
  mode.set('first');
  isDouble.set(false);
  mount(ROOT_TAG, FramedApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

const boxes = () => fabric.findAll(each => each.viewName === 'RNCBox');

describe('a host view around native views, in an angular port', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Framed')).toBe('ported');
  });

  it('draws the native view inside the host view', () => {
    expect(live.serialize(live.appRoot())).toBe('#surface(RCTView(RNCBox))');
  });

  it('gives each element its own props, and follows an input', async () => {
    expect(payloadOf(boxes()[0].handle).mode).toBe('first');

    mode.set('changed');
    await tick();
    await tick();

    expect(payloadOf(boxes()[0].handle).mode).toBe('changed');
  });

  it('draws a second view only while its condition holds', async () => {
    isDouble.set(true);
    await tick();
    await tick();

    expect(boxes().map(each => payloadOf(each.handle).mode)).toEqual([
      'first',
      'second',
    ]);

    isDouble.set(false);
    await tick();
    await tick();

    expect(live.serialize(live.appRoot())).toBe('#surface(RCTView(RNCBox))');
  });
});
