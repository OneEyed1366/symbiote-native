import { join } from 'node:path';
import type { Component } from 'svelte';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const source = `
  import type { PropsWithChildren } from 'react';
  import { View } from 'react-native';
  function Box({ name, ...props }: PropsWithChildren<{ name: string }>) {
    const children = props.children;
    const label = children === undefined ? 'empty' : name;
    return <View {...props} testID="box" accessibilityLabel={label} />;
  }
  export function App() {
    return <Box name="filled"><View testID="child" /></Box>;
  }
`;

const replacementSource = source
  .replace(
    'function Box(',
    'const drawReplacement = () => <View testID="replacement" />;\n  function Box(',
  )
  .replace(
    'accessibilityLabel={label} />',
    'accessibilityLabel={label} children={drawReplacement()} />',
  );

it.each([
  { input: source, child: 'child', scenario: 'forwards the original slot' },
  {
    input: replacementSource,
    child: 'replacement',
    scenario: 'draws explicit children after a spread',
  },
])(
  'reads the original children in the script and $scenario',
  async ({ input, child }) => {
    const target = PORT_TARGET.svelte;
    const ported = portSource(
      `svelte-rest-children/${child}`,
      { 'index.tsx': input },
      target,
    );
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
    const { App }: { App: Component } = await import(
      /* @vite-ignore */ join(ported.outDir, ported.entryOut)
    );
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const rootTag = 90_823;
    try {
      mount(rootTag, App);
      await new Promise(resolve => setTimeout(resolve, 0));
      const box = live.findLive(
        live.appRoot(),
        node => node.props.testID === 'box',
      );
      expect(box?.props.accessibilityLabel).toBe('filled');
      expect(box?.children.map(node => node.props.testID)).toEqual([child]);
    } finally {
      unmount(rootTag);
    }
  },
);
