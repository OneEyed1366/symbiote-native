// A kept class hierarchy in Svelte draws what `render` hands back, one instance for the component
import '../slow-compile.fixture';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import { HIERARCHY } from '../port/class-hierarchy.fixture';
import type {
  IKeptHandle,
  ITickerHandle,
} from '../port/class-hierarchy.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

// The real one boots react-native; the spec only has to name its view
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const fabric = installRecordingFabric();
const ported = portSource('kept-svelte-run', HIERARCHY, PORT_TARGET.svelte);
const port = await import(/* @vite-ignore */ join(ported.outDir, 'index.ts'));

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/kept-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_772;
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const find = (testID: string) =>
  fabric.find(node => node.props.testID === testID);

describe('a kept class hierarchy in svelte at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('renders stored JSX under a class selected from a tag table', async () => {
    const result = portSource(
      'stored-jsx-svelte',
      {
        ...HIERARCHY,
        'tags.ts': `import Wrap from './Wrap'; export const tags = { group: Wrap };`,
        'tree.tsx': `
        import type { JSX } from 'react';
        import { View } from 'react-native';
        import { tags } from './tags';
        type ITree = { children: (JSX.Element | string)[] };
        export function leaf(): JSX.Element | string { return <View testID="stored-leaf" />; }
        export function Tree({ tree }: { tree: ITree }) {
          const Group = tags.group;
          const children = tree.children;
          return <Group>{children}</Group>;
        }`,
        'index.ts': `export { Tree, leaf } from './tree';`,
      },
      PORT_TARGET.svelte,
    );
    expect(result.entries.filter(entry => entry.status !== 'ported')).toEqual(
      [],
    );
    expect.soft(typecheckPort(result.outDir, PORT_TARGET.svelte)).toEqual([]);
    const { Tree, leaf } = await import(
      /* @vite-ignore */ join(result.outDir, 'index.ts')
    );
    mount(ROOT_TAG, Tree, { tree: { children: [leaf()] } });
    await tick();
    expect(find('stored-leaf')).toBeDefined();
  });

  it('paints the defaults of the class, and keeps one instance that holds the node', async () => {
    const handles: IKeptHandle[] = [];
    const onDraw = vi.fn();
    mount(ROOT_TAG, port.Circle, {
      testID: 'kept-circle',
      onDraw,
      ref: (handle: IKeptHandle) => handles.push(handle),
    });
    await tick();

    expect(find('kept-circle')?.props.accessibilityLabel).toBe('none:0');
    expect(handles[0]?.root).toBeTruthy();
    expect(onDraw).toHaveBeenCalledTimes(1);
  });

  it('draws another kept component, handing its instance on', async () => {
    const handles: IKeptHandle[] = [];
    mount(ROOT_TAG, port.Halo, {
      testID: 'kept-halo',
      ref: (handle: IKeptHandle) => handles.push(handle),
    });
    await tick();

    expect(find('kept-halo')?.viewName).toBe('KeptCircle');
    expect(handles[0]?.root).toHaveProperty('refMethod');
  });

  it('follows a changed prop and hands the children written under it to what it draws', async () => {
    const { default: parent } = await import(/* @vite-ignore */ PARENT_FILE);
    const caller: { rename?: (next: string) => void } = {};
    mount(ROOT_TAG, parent, {
      Kept: port.Circle,
      expose: (rename: (next: string) => void) => void (caller.rename = rename),
    });
    await tick();
    const circle = find('kept-parent');
    const inner = find('kept-parent-inner');

    expect(circle?.props.accessibilityLabel).toBe('first:0');
    expect(inner && fabric.parentOf(inner.handle)).toBe(circle?.handle);

    caller.rename?.('second');
    await tick();

    expect(find('kept-parent')?.props.accessibilityLabel).toBe('second:0');
  });

  // A field is not reactive, so only `forceUpdate` shows the change
  it('draws again when the class asks it to', async () => {
    const handles: ITickerHandle[] = [];
    mount(ROOT_TAG, port.Ticker, {
      testID: 'kept-ticker',
      ref: (handle: ITickerHandle) => handles.push(handle),
    });
    await tick();

    handles[0]?.tick();
    await tick();

    expect(find('kept-ticker')?.props.accessibilityLabel).toBe('1');
  });
});
