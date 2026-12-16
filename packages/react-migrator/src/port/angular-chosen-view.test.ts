// A tag picked between native views, ported to Angular and mounted: the view follows the choice
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { CHOSEN_VIEW } from './chosen-view.fixture';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

// The real one boots react-native; the spec only has to name its view
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

// The view is the whole component, as a picker draws one of two native views
const ROOTED = [
  "import * as React from 'react';",
  "import Drop, { Commands as DropCommands } from './DropNativeComponent';",
  "import Dialog, { Commands as DialogCommands } from './DialogNativeComponent';",
  'export function Rooted({ isDrop }: { isDrop: boolean }) {',
  '  const boxRef = React.useRef(null);',
  '  const Chosen = isDrop ? Drop : Dialog;',
  '  const focus = () => {',
  '    if (boxRef.current === null) return;',
  '    if (isDrop) DropCommands.focus(boxRef.current);',
  '    else DialogCommands.focus(boxRef.current);',
  '  };',
  '  return <Chosen ref={boxRef} testID="rooted" onLayout={focus} />;',
  '}',
].join('\n');

const { 'index.tsx': chooser, ...specs } = CHOSEN_VIEW;
const files = {
  'index.ts': "export * from './Chooser';\nexport * from './Rooted';",
  'Chooser.tsx': chooser,
  'Rooted.tsx': ROOTED,
  ...specs,
};
const ported = portSource('angular-chosen-view', files, PORT_TARGET.angular);
const aotDir = `${ported.outDir}-aot`;
const isPorted =
  statusOf(ported, 'Chooser') === 'ported' &&
  statusOf(ported, 'Rooted') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const { Chooser, Rooted } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Chooser: class {}, Rooted: class {} };

const ROOT_TAG = 90_713;
const fabric = installRecordingFabric();
const isDrop = signal(false);

@Component({
  selector: 'chooser-app',
  standalone: true,
  imports: [Chooser, Rooted],
  template: `<Chooser [isDrop]="isDrop()" /><Rooted [isDrop]="isDrop()" />`,
})
class ChooserApp {
  readonly isDrop = isDrop;
}
registerComposedComponent('chooser-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  isDrop.set(false);
  fabric.reset();
  mount(ROOT_TAG, ChooserApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

// The recording keeps a replaced node too, so the one on screen is the last created
const drawnView = (testID: string): string | undefined =>
  fabric.findAll(each => each.props.testID === testID).at(-1)?.viewName;

// The layout event of the view runs the component's `focus`, which sends the view's command
function focusSent(testID: string): unknown {
  fabric.commands.length = 0;
  const target = fabric.find(each => each.props.testID === testID);
  fabric.fireEvent(Object(target?.instanceHandle), 'topLayout', {});
  return fabric.commands.map(each => [each.viewName, each.commandName]);
}

// The chosen view below a view, and the chosen view as the whole component
describe.each([
  ['chosen', 'Chooser', 'outer'],
  ['rooted', 'Rooted', 'rooted'],
])('a chosen native view as %s, in an angular port', (shown, name, laidOut) => {
  it('is reported as ported', () => {
    expect(statusOf(ported, name)).toBe('ported');
  });

  it('is drawn by its view name and takes the command on its own node', () => {
    expect([drawnView(shown), focusSent(laidOut)]).toEqual([
      'RNTDialog',
      [['RNTDialog', 'focus']],
    ]);
  });

  it('draws the other view and sends to it once the choice changes', async () => {
    isDrop.set(true);
    await tick();
    await tick();

    expect([drawnView(shown), focusSent(laidOut)]).toEqual([
      'RNTDrop',
      [['RNTDrop', 'focus']],
    ]);
  });
});
