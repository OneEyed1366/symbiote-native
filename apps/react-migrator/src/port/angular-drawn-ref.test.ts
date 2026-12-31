// A ref on a native view drawn inside the root, ported to Angular and mounted
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { getNativeTag, isSymbioteNode } from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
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

// The shape of a lottie view: the drawn native view hands its host to a function of the component
const REFFED = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  "import NativeBox from './specs/BoxNativeComponent';",
  'type ReffedProps = { isShown?: boolean; onBox?: (node: unknown) => void };',
  'export function Reffed({ isShown, onBox }: ReffedProps) {',
  '  function captureRef(node: React.ElementRef<typeof NativeBox>) {',
  '    onBox?.(node);',
  '  }',
  '  return (',
  '    <View>',
  '      {isShown ? <NativeBox ref={captureRef} /> : null}',
  '    </View>',
  '  );',
  '}',
].join('\n');

const ported = portSource(
  'angular-drawn-ref',
  {
    'index.ts': "export * from './Reffed';",
    'Reffed.tsx': REFFED,
    'specs/BoxNativeComponent.ts': SPEC,
  },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Reffed') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
vi.doMock(`${aotDir}/specs/BoxNativeComponent.js`, () => ({
  default: 'RNCBox',
}));
const { Reffed } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Reffed: class {} };

const ROOT_TAG = 90_703;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const isShown = signal(true);
const received: unknown[] = [];

@Component({
  selector: 'reffed-app',
  standalone: true,
  imports: [Reffed],
  template: `<Reffed [isShown]="isShown()" [onBox]="onBox" />`,
})
class ReffedApp {
  readonly isShown = isShown;
  readonly onBox = (node: unknown): void => {
    expect(isSymbioteNode(node) && getNativeTag(node)).toEqual(
      expect.any(Number),
    );
    received.push(node);
  };
}
registerComposedComponent('reffed-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const settle = async (): Promise<void> => {
  await tick();
  await tick();
};

beforeEach(async () => {
  fabric.reset();
  received.length = 0;
  isShown.set(true);
  mount(ROOT_TAG, ReffedApp);
  await settle();
});
afterEach(() => unmount(ROOT_TAG));

describe('a ref on a native view drawn inside the root, in an angular port', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Reffed')).toBe('ported');
  });

  it('hands the drawn view to the function once it exists', () => {
    expect(live.serialize(live.appRoot())).toBe('#surface(RCTView(RNCBox))');
    expect(received).toHaveLength(1);
    expect(received[0]).toBeTruthy();
  });

  it('hands the view again when it comes back, and never a missing one', async () => {
    isShown.set(false);
    await settle();
    isShown.set(true);
    await settle();

    expect(received).toHaveLength(2);
    expect(received.every(Boolean)).toBe(true);
  });
});
