// A component that takes a React `StyleProp`, ported to Angular: an array arrives as `[styleProp]`
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

const STYLED = [
  "import { View } from 'react-native';",
  "import type { StyleProp, ViewStyle } from 'react-native';",
  'export type StyledProps = { style?: StyleProp<ViewStyle> };',
  'export function Styled({ style }: StyledProps) {',
  '  return <View style={style} />;',
  '}',
].join('\n');

const ported = portSource(
  'angular-style-input',
  { 'index.ts': "export * from './Styled';", 'Styled.tsx': STYLED },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Styled') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const { Styled } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Styled: class {} };

const ROOT_TAG = 90_705;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

@Component({
  selector: 'styled-app',
  standalone: true,
  imports: [Styled],
  template: `<Styled [styleProp]="[{ opacity: 0.5 }, { margin: 2 }]" />`,
})
class StyledApp {}
registerComposedComponent('styled-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  fabric.reset();
  mount(ROOT_TAG, StyledApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

describe('a style input in an angular port', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Styled')).toBe('ported');
  });

  it('takes an array style through the input `styleProp`', () => {
    const views = fabric.findAll(each => each.viewName === 'RCTView');

    expect(live.serialize(live.appRoot())).toBe('#surface(RCTView)');
    expect(views.map(each => payloadOf(each.handle))).toContainEqual(
      expect.objectContaining({ opacity: 0.5, margin: 2 }),
    );
  });
});
