// As React's, a ported effect runs once the engine has committed what it writes to.
// No Angular port keeps a ref of its own yet, so the copied runtime is driven by hand
import '@angular/compiler';
import { Component, ViewChild, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  SYMBIOTE_ELEMENTS,
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { hostInstance } from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { join } from 'node:path';
import { PORT_TARGET } from './port-package';
import { portSource } from './rules-harness';

// Any ported effect brings the runtime along, with what the runtime imports
const COPIES_RUNTIME = {
  'index.tsx': [
    "import * as React from 'react';",
    'export const Idle = () => {',
    '  React.useEffect(() => {}, []);',
    '  return null;',
    '};',
  ].join('\n'),
};
const ported = portSource(
  'effect-timing-angular',
  COPIES_RUNTIME,
  PORT_TARGET.angular,
);
const { runEffect } = await import(
  /* @vite-ignore */ join(ported.outDir, 'effect.ts')
);

const ROOT_TAG = 90_793;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const propsOf = (testID: string) =>
  live.findLive(live.appRoot(), node => node.props.testID === testID)?.props;
const shown = signal(false);

type IViewRef = { nativeElement: unknown };

@Component({
  selector: 'timing-box',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `<view #outer testID="outer">
    @if (isShown()) {
      <view #late testID="late"></view>
    }
  </view>`,
})
class TimingBox {
  @ViewChild('outer') outer?: IViewRef;
  @ViewChild('late') late?: IViewRef;
  readonly isShown = shown;

  constructor() {
    runEffect(() => {
      hostInstance(this.outer?.nativeElement)?.setNativeProps({
        nativeID: 'mounted',
      });
    }, []);
    runEffect(() => {
      hostInstance(this.late?.nativeElement)?.setNativeProps({
        nativeID: 'shown',
      });
    }, [() => shown()]);
    runEffect(() => {
      const hint = shown() ? 'every' : 'none';
      hostInstance(this.late?.nativeElement)?.setNativeProps({
        accessibilityHint: hint,
      });
    });
  }
}

registerComposedComponent('timing-box');

describe('a native write of an effect, in the Angular port runtime', () => {
  it('reaches the node on mount and after the state that brings one in', async () => {
    mount(ROOT_TAG, TimingBox);
    await tick();
    await tick();
    const mounted = propsOf('outer')?.nativeID;
    shown.set(true);
    await tick();
    await tick();
    const late = propsOf('late');
    unmount(ROOT_TAG);

    expect([mounted, late?.nativeID, late?.accessibilityHint]).toEqual([
      'mounted',
      'shown',
      'every',
    ]);
  });
});
