// A component that hands methods to its parent through a forwarded ref, ported to Angular
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, ViewChild } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

// The shape of a lottie view: the parent calls `play`, which reads the props as they are then
const HANDLED = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export type HandledHandle = { play: (from?: number) => void; reset: () => void };',
  'type HandledProps = { onPlay?: (from: number) => void; onReset?: () => void };',
  'export const Handled = React.forwardRef<HandledHandle, HandledProps>(function Handled(',
  '  { onPlay, onReset },',
  '  ref,',
  ') {',
  '  React.useImperativeHandle(ref, () => ({',
  '    play: (from?: number) => onPlay?.(from ?? -1),',
  '    reset: () => onReset?.(),',
  '  }));',
  '  return <View testID="handled" />;',
  '});',
].join('\n');

const ported = portSource(
  'angular-handle',
  { 'index.ts': "export * from './Handled';", 'Handled.tsx': HANDLED },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Handled') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const { Handled } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Handled: class {} };

const ROOT_TAG = 90_704;
installRecordingFabric();
const plays: number[] = [];
let resets = 0;
let handled: { play(from?: number): void; reset(): void } | undefined;

@Component({
  selector: 'handled-app',
  standalone: true,
  imports: [Handled],
  template: `<Handled [onPlay]="onPlay" [onReset]="onReset" />`,
})
class HandledApp {
  @ViewChild(Handled) set child(value: typeof handled) {
    handled = value;
  }
  readonly onPlay = (from: number): void => {
    plays.push(from);
  };
  readonly onReset = (): void => {
    resets += 1;
  };
}
registerComposedComponent('handled-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  plays.length = 0;
  handled = undefined;
  resets = 0;
  mount(ROOT_TAG, HandledApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

describe('a forwarded ref with an imperative handle, in an angular port', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Handled')).toBe('ported');
  });

  it('gives the parent the methods of the handle', () => {
    handled?.play(12);
    handled?.play();
    handled?.reset();

    expect(plays).toEqual([12, -1]);
    expect(resets).toBe(1);
  });
});
