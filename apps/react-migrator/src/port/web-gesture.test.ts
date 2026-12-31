import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser, Element } from '@xmldom/xmldom';
import { Component, PureComponent } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const entry = 'RNGestureHandlerModule.web.ts';
const source = readFileSync(
  join(
    import.meta.dirname,
    '../../node_modules/react-native-gesture-handler/src',
    entry,
  ),
  'utf8',
);
const files = {
  'index.ts': `export { default } from './RNGestureHandlerModule.web';`,
  [entry]: source,
  'web/Gestures.ts': 'export const Gestures = {};',
  'web/tools/GestureHandlerWebDelegate.ts':
    'export class GestureHandlerWebDelegate {}',
  'web/tools/InteractionManager.ts': 'export default {};',
  'web/tools/NodeManager.ts': `
    export const calls: unknown[] = [];
    class Handler {
      init(view: unknown) { calls.push(view); }
    }
    export default {
      getHandler: () => new Handler(),
      dropGestureHandler: (tag: number) => calls.push(tag),
    };`,
};

async function load(dir: string) {
  const { default: gestures } = await import(
    /* @vite-ignore */ join(dir, entry)
  );
  const { calls } = await import(
    /* @vite-ignore */ join(dir, 'web/tools/NodeManager.ts')
  );
  return (view: unknown) => {
    calls.length = 0;
    let error;
    try {
      gestures.attachGestureHandler(7, view, 1, { current: {} });
    } catch (caught) {
      if (!(caught instanceof Error)) throw caught;
      error = caught.message;
    }
    gestures.dropGestureHandler(7);
    gestures.dropGestureHandler(8);
    return {
      error,
      attached: calls[0] === view,
      drops: calls.filter(Number.isInteger),
    };
  };
}

afterEach(() => vi.unstubAllGlobals());

it.each(Object.values(PORT_TARGET))(
  'matches web gesture attachment and failed-attach cleanup on %s',
  async target => {
    vi.stubGlobal('Element', Element);
    const port = portSource(`web-gesture/${target}`, files, target);
    expect(port.entries.filter(row => row.status === 'refused')).toEqual([]);
    const upstream = await load(join(port.outDir, '../in'));
    const generated = await load(port.outDir);
    const dom = new DOMParser().parseFromString(
      '<button/>',
      'text/html',
    ).documentElement;
    for (const view of [dom, new Component({}), new PureComponent({})]) {
      const expected = upstream(view);
      expect(expected).toEqual({
        attached: true,
        drops: [7, 8],
        error: undefined,
      });
      expect(generated(view)).toEqual(expected);
    }
    for (const view of [null, {}, { isReactComponent: true }]) {
      const expected = upstream(view);
      expect(expected).toEqual({
        attached: false,
        drops: [8],
        error:
          'Handler with tag 7 received child that is not valid HTML element.',
      });
      expect(generated(view)).toEqual(expected);
    }
  },
);
