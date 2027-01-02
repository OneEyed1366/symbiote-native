// A prop the base of every view already takes as an input, typed wider than the base types it
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

// Flow's `?string` is a `string | null`, which a base input of `string | undefined` cannot take
const LABELED = [
  "import { View } from 'react-native';",
  'export type LabeledProps = { testID?: string | null; accessibilityLabel?: string | null };',
  'export function Labeled({ testID, accessibilityLabel }: LabeledProps) {',
  '  return <View testID={testID ?? undefined} accessibilityLabel={accessibilityLabel ?? undefined} />;',
  '}',
].join('\n');

const ported = portSource(
  'angular-base-input',
  { 'index.ts': "export * from './Labeled';", 'Labeled.tsx': LABELED },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Labeled') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const { Labeled } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Labeled: class {} };

const ROOT_TAG = 90_707;
const fabric = installRecordingFabric();

@Component({
  selector: 'labeled-app',
  standalone: true,
  imports: [Labeled],
  template: `<Labeled testID="box" accessibilityLabel="hello" />`,
})
class LabeledApp {}
registerComposedComponent('labeled-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  fabric.reset();
  mount(ROOT_TAG, LabeledApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

describe('a prop the view base takes already, in an angular port', () => {
  it('is reported as ported and builds', () => {
    expect(statusOf(ported, 'Labeled')).toBe('ported');
  });

  it('reaches the native view through the base input', () => {
    const views = fabric.findAll(each => each.viewName === 'RCTView');

    expect(views.map(each => payloadOf(each.handle))).toContainEqual(
      expect.objectContaining({ accessibilityLabel: 'hello', testID: 'box' }),
    );
  });
});
