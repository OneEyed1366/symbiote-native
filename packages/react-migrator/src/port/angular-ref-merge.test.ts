// An Angular component exposes node methods for a forwarded ref merged with its own box
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, ViewChild } from '@angular/core';
import { afterEach, describe, expect, it } from 'vitest';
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
import { MERGED_REF } from './ref-merge.fixture';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const ported = portSource('ref-merge-angular', MERGED_REF, PORT_TARGET.angular);
const isPorted = statusOf(ported, 'Box') === 'ported';
const aotDir = `${ported.outDir}-aot`;
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const loaded = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Box: class {} };

const ROOT_TAG = 90_783;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

let activeBox:
  { setNativeProps: (props: Record<string, unknown>) => void } | undefined;

@Component({
  selector: 'ref-merge-app',
  standalone: true,
  imports: [loaded.Box],
  template: `<Box #box label="hi"></Box>`,
})
class RefMergeApp {
  @ViewChild('box')
  set box(
    value:
      { setNativeProps: (props: Record<string, unknown>) => void } | undefined,
  ) {
    activeBox = value;
  }
}
registerComposedComponent('ref-merge-app');

describe('merged refs, in an Angular port', () => {
  afterEach(() => {
    activeBox = undefined;
    unmount(ROOT_TAG);
  });

  it('is ported and passes tsc', () => {
    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('reaches the inner host node through both the own ref and the component handle', async () => {
    fabric.reset();
    mount(ROOT_TAG, RefMergeApp);
    await tick();
    await tick();
    activeBox?.setNativeProps({ testID: 'parent' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'parent',
    );

    expect(marked.map(node => [node.viewName, node.props.nativeID])).toEqual([
      ['RCTText', 'own'],
    ]);
  });
});
