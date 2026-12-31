// A native ref's TS cast is transparent in an Angular port, a component ref stays refused
import '@angular/compiler';
import { Component, ViewChild, signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { castNativeRef } from './cast-native-ref.fixture';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const ported = portSource(
  'cast-native-ref-angular',
  castNativeRef(),
  PORT_TARGET.angular,
);
const isPorted = statusOf(ported, 'Pressable') === 'ported';
const aotDir = `${ported.outDir}-aot`;
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
vi.doMock(`${aotDir}/NativeButton.js`, () => ({
  default: 'RNGestureHandlerButton',
}));
const loaded = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Pressable: class {} };

const ROOT_TAG = 90_848;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
let active:
  { setNativeProps: (props: Record<string, unknown>) => void } | undefined;

const shown = signal(true);

@Component({
  selector: 'cast-native-ref-app',
  standalone: true,
  imports: [loaded.Pressable],
  template: '@if (shown()) { <Pressable #pressable /> }',
})
class CastNativeRefApp {
  readonly shown = shown;

  @ViewChild('pressable')
  set pressable(
    value:
      { setNativeProps: (props: Record<string, unknown>) => void } | undefined,
  ) {
    active = value;
  }
}
registerComposedComponent('cast-native-ref-app');

describe('a native ref with a TS cast, in an Angular port', () => {
  afterEach(() => {
    active = undefined;
    shown.set(true);
    unmount(ROOT_TAG);
  });

  it('passes tsc and hands the native node to the parent', async () => {
    expect(statusOf(ported, 'Pressable')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
    fabric.reset();
    shown.set(true);
    mount(ROOT_TAG, CastNativeRefApp);
    await tick();
    await tick();
    active?.setNativeProps({ testID: 'parent' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'parent',
    );
    expect(marked.map(node => node.viewName)).toEqual([
      'RNGestureHandlerButton',
    ]);
    const button = marked[0]!.handle;

    const detached = active;
    shown.set(false);
    await tick();
    await tick();
    expect(() => detached?.setNativeProps({ testID: 'stale' })).not.toThrow();
    await tick();
    expect(live.nodeOf(button).props.testID).toBe('parent');
    expect(
      live.findAllLive(live.appRoot(), node => node.viewName !== '#surface'),
    ).toEqual([]);
  });

  it('refuses the same cast on an unrelated component', () => {
    const files = castNativeRef(
      'ref as React.Ref<React.ComponentRef<typeof Child>>',
    );
    const other = portSource(
      'cast-child-ref-angular',
      {
        ...files,
        'index.tsx': files['index.tsx']
          ?.replace("import NativeButton from './NativeButton';", '')
          .replaceAll('NativeButton', 'Child'),
        'Child.tsx':
          'export const Child = (props: { label?: string }) => <span>{props.label}</span>;',
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(other, 'Pressable')).toBe(
      'a forwarded ref below the root: no rule yet',
    );
  });
});
