// A component that draws another ported component of its package, ported to Angular and mounted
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

const INNER = [
  "import type { ViewProps } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  'export type InnerProps = ViewProps & { mode?: string };',
  'export function Inner({ mode, ...props }: InnerProps) {',
  '  return <NativeBox {...props} mode={mode} />;',
  '}',
].join('\n');

// The shape of `Picker`: it draws the component of its platform and hands every prop on
const OUTER = [
  "import { Inner } from './Inner';",
  "import type { InnerProps } from './Inner';",
  'export function Outer(props: InnerProps) {',
  '  return <Inner {...props} />;',
  '}',
].join('\n');

const ported = portSource(
  'angular-component-child',
  {
    'index.ts': "export * from './Inner';\nexport * from './Outer';",
    'Inner.tsx': INNER,
    'Outer.tsx': OUTER,
    'specs/NativeBox.ts': SPEC,
  },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Outer') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
vi.doMock(`${aotDir}/specs/NativeBox.js`, () => ({ default: 'RNCBox' }));
const { Outer } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Outer: class {} };

const ROOT_TAG = 90_706;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const mode = signal('first');

@Component({
  selector: 'outer-app',
  standalone: true,
  imports: [Outer],
  template: `<Outer [mode]="mode()" testID="outer" />`,
})
class OuterApp {
  readonly mode = mode;
}
registerComposedComponent('outer-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  fabric.reset();
  mode.set('first');
  mount(ROOT_TAG, OuterApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

const boxes = () => fabric.findAll(each => each.viewName === 'RNCBox');

describe('a component drawing another component, in an angular port', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Outer')).toBe('ported');
  });

  it('draws the native view of the child and hands the props on', () => {
    expect(live.serialize(live.appRoot())).toBe('#surface(RNCBox)');
    expect(payloadOf(boxes()[0].handle)).toMatchObject({
      mode: 'first',
      testID: 'outer',
    });
  });

  it('follows an input through the child', async () => {
    mode.set('changed');
    await tick();
    await tick();

    expect(payloadOf(boxes()[0].handle).mode).toBe('changed');
  });
});
