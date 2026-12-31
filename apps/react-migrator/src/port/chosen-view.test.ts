// A tag picked between native views is a native view: its ref holds the node
import { h } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { CHOSEN_VIEW, OVERRIDDEN_VIEW } from './chosen-view.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// The real one boots react-native; the spec only has to name its view
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const ROOT_TAG = 90_830;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

// Ports one component, draws it, then lays out the view around it to send its command
async function drawnAndSent(
  [files, name, props]: readonly [
    Record<string, string>,
    string,
    Record<string, unknown>,
  ],
  target: typeof PORT_TARGET.vueSfc | typeof PORT_TARGET.vueTsx,
) {
  // vitest compiles Vue JSX only under a `vue-tsx` folder
  const ported = portSource(`chosen-view-${name}/${target}`, files, target);
  expect(statusOf(ported, name)).toBe('ported');
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
  const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
  const port: Record<string, Component> = await import(
    /* @vite-ignore */ join(ported.outDir, entry)
  );
  fabric.reset();

  mount(ROOT_TAG, { render: (): VNode => h(port[name] ?? {}, props) });
  await tick();
  const drawn = fabric.find(node => node.props.testID === 'chosen')?.viewName;
  const outer = fabric.find(node => node.props.testID === 'outer');
  fabric.fireEvent(Object(outer?.instanceHandle), 'topLayout', {});
  const sent = fabric.commands.map(each => [each.viewName, each.commandName]);
  unmount(ROOT_TAG);
  return [drawn, sent];
}

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a chosen native view, in %s',
  target => {
    it('is drawn by its view name and takes the command on its own node', async () => {
      const seen = await drawnAndSent(
        [CHOSEN_VIEW, 'Chooser', { isDrop: false }],
        target,
      );

      expect(seen).toEqual(['RNTDialog', [['RNTDialog', 'focus']]]);
    });

    it('is the view its caller names, where the source lets one be put in its place', async () => {
      const props = { config: { component: 'RNTMine' } };
      const seen = await drawnAndSent(
        [OVERRIDDEN_VIEW, 'Overridable', props],
        target,
      );

      expect(seen).toEqual(['RNTMine', [['RNTMine', 'focus']]]);
    });
  },
);
