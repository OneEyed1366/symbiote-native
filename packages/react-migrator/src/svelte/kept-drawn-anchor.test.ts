import '../slow-compile.fixture';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { build } from 'esbuild';
import { mount, unmount } from '@symbiote-native/svelte';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const SOURCE = {
  'anim.tsx': `
import * as React from 'react';
import { View } from 'react-native';
export class AnimView extends React.Component<any> {
  render() {
    const { children, ...rest } = this.props;
    return <View {...rest}>{children}</View>;
  }
}
`,
  'index.tsx': `
import * as React from 'react';
import { TouchableWithoutFeedback, View } from 'react-native';
import { AnimView } from './anim';
type IProps = { onPress?: () => void };
type IState = { count: number };
export default class AnchorBox extends React.Component<IProps, IState> {
  state: IState = { count: 0 };
  render() {
    const { onPress } = this.props;
    return (
      <View pointerEvents="box-none">
        <TouchableWithoutFeedback onPress={() => { this.setState({ count: this.state.count + 1 }); onPress?.(); }}>
          <AnimView testID="tbf-child" style={{ backgroundColor: 'black' }} />
        </TouchableWithoutFeedback>
        <View testID="sibling-body" />
      </View>
    );
  }
}
`,
};

async function loadWithProductionSvelte(
  outDir: string,
): Promise<Record<string, unknown>> {
  const transformer = await import(
    /* @vite-ignore */ '../../../../adapters/svelte/metro-svelte-transformer.cjs'
  );
  const plugin = {
    name: 'metro-svelte-tree',
    setup(b: import('esbuild').PluginBuild) {
      b.onLoad({ filter: /\.svelte$/ }, args => ({
        contents: transformer.compileSvelteFile(
          readFileSync(args.path, 'utf8'),
          args.path,
        ),
        loader: 'js',
      }));
      b.onLoad({ filter: /\.svelte\.ts$/ }, args => ({
        contents: transformer.compileSvelteModuleFile(
          readFileSync(args.path, 'utf8'),
          args.path,
        ),
        loader: 'js',
      }));
    },
  };
  const result = await build({
    entryPoints: [join(outDir, 'index.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    conditions: ['svelte-custom-renderer', 'browser'],
    external: [
      'svelte',
      'svelte/*',
      '@symbiote-native/engine',
      '@symbiote-native/svelte',
      '@symbiote-native/svelte/*',
      'react',
    ],
    plugins: [plugin],
  });
  const file = join(outDir, `prod-bundle-${Date.now()}.mjs`);
  writeFileSync(file, result.outputFiles[0].text);
  return import(/* @vite-ignore */ pathToFileURL(file).href);
}

const ROOT_TAG = 90_773;

describe('kept class drawing a touchable-without-feedback in svelte', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws and arms the backdrop child under production tree fragments', async () => {
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const ported = portSource(
      'svelte-kept-tbf-prod',
      SOURCE,
      PORT_TARGET.svelte,
    );
    const mod = await loadWithProductionSvelte(ported.outDir);
    const onPress = vi.fn();
    mount(ROOT_TAG, mod.default as never, { onPress });
    await new Promise(r => setTimeout(r, 40));

    const child = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'tbf-child',
    );
    expect(child).toBeDefined();
    if (!child) throw new Error('missing child');
    fabric.fireEvent(child.instanceHandle, 'topTouchStart', {
      nativeEvent: { pageX: 1, pageY: 1 },
    });
    fabric.fireEvent(child.instanceHandle, 'topTouchEnd', {
      nativeEvent: { pageX: 1, pageY: 1 },
    });
    await new Promise(r => setTimeout(r, 20));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
