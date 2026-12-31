// Children a component reads as data, ported to Angular and mounted: each one is a registered item
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const SPEC = [
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  "import type { ViewProps } from 'react-native';",
  'export interface NativeProps extends ViewProps {',
  '  labels?: ReadonlyArray<string>;',
  '}',
  "export default codegenNativeComponent<NativeProps>('RNCMenu');",
].join('\n');

// The shape of a picker: its options are children it reads for their props and never draws
const ITEM = [
  'export type ItemProps = { label: string; value?: string };',
  'export function Item(_props: ItemProps) {',
  '  return null;',
  '}',
].join('\n');

const MENU = [
  "import * as React from 'react';",
  "import NativeMenu from './specs/MenuNativeComponent';",
  "import type { ItemProps } from './Item';",
  'type MenuProps = { children?: React.ReactNode };',
  'export function Menu(props: MenuProps) {',
  '  const labels = React.useMemo(() => {',
  '    const found = React.Children.toArray<React.ReactElement<ItemProps>>(props.children);',
  '    return found.map(child => child.props.label);',
  '  }, [props.children]);',
  '  return <NativeMenu labels={labels} />;',
  '}',
].join('\n');

const ported = portSource(
  'angular-children-data',
  {
    'index.ts': "export * from './Item';\nexport * from './Menu';",
    'Item.tsx': ITEM,
    'Menu.tsx': MENU,
    'specs/MenuNativeComponent.ts': SPEC,
  },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted =
  statusOf(ported, 'Menu') === 'ported' &&
  statusOf(ported, 'Item') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
vi.doMock(`${aotDir}/specs/MenuNativeComponent.js`, () => ({
  default: 'RNCMenu',
}));
const { Item, Menu } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Item: class {}, Menu: class {} };

const ROOT_TAG = 90_709;
const fabric = installRecordingFabric();
const second = signal('beta');

@Component({
  selector: 'menu-app',
  standalone: true,
  imports: [Menu, Item],
  template: `<Menu><Item label="alpha" /><Item [label]="second()" /></Menu>`,
})
class MenuApp {
  readonly second = second;
}
registerComposedComponent('menu-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  second.set('beta');
  fabric.reset();
  mount(ROOT_TAG, MenuApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

const labelsOnScreen = (): unknown =>
  fabric
    .findAll(each => each.viewName === 'RNCMenu')
    .map(each => payloadOf(each.handle).labels)
    .at(-1);

describe('children read as data, in an angular port', () => {
  it('is reported as ported, the reader and the item', () => {
    expect([statusOf(ported, 'Menu'), statusOf(ported, 'Item')]).toEqual([
      'ported',
      'ported',
    ]);
  });

  it('hands the props of each child to the native view, in order', () => {
    expect(labelsOnScreen()).toEqual(['alpha', 'beta']);
  });

  it('follows an input of a child', async () => {
    second.set('gamma');
    await tick();
    await tick();

    expect(labelsOnScreen()).toEqual(['alpha', 'gamma']);
  });
});
