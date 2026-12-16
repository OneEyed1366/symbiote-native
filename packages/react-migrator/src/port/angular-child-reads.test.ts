// As `react-native-svg` gradients: an Angular kept class reads props of its headless children
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { typecheckPort } from '../oracle/typecheck';
import { CHILD_READS } from './child-reads.fixture';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const ported = portSource(
  'angular-child-reads',
  CHILD_READS,
  PORT_TARGET.angular,
);
const isPorted =
  statusOf(ported, 'readStops') === 'ported' &&
  statusOf(ported, 'Gradient') === 'ported';
const aotDir = `${ported.outDir}-aot`;
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
vi.doMock(`${aotDir}/GradientNativeComponent.js`, () => ({
  default: 'KeptGradient',
}));
const loaded = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Gradient: class {}, Mark: class {} };

const ROOT_TAG = 90_816;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

@Component({
  selector: 'gradient-app',
  standalone: true,
  imports: [loaded.Gradient, loaded.Mark],
  template: `
    <Gradient testID="gradient">
      <Mark [stepOffset]="1"></Mark>
      <Mark [stepOffset]="2"></Mark>
      <Mark></Mark>
    </Gradient>
  `,
})
class GradientApp {}
registerComposedComponent('gradient-app');

describe('child props read in an angular port', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('is ported and passes tsc', () => {
    expect(statusOf(ported, 'readStops')).toBe('ported');
    expect(statusOf(ported, 'Gradient')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('reads the props of every headless child in the order written', async () => {
    fabric.reset();
    mount(ROOT_TAG, GradientApp);
    await tick();
    await tick();

    const nodes = fabric.findAll(each => each.viewName === 'KeptGradient');
    const last = nodes.at(-1);
    const payload = last === undefined ? undefined : payloadOf(last.handle);
    expect(payload?.offsets).toEqual([1, 2, 0]);
  });
});
