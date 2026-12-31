// Nullish child projection (`children ?? fallback`) in Svelte components
import { join } from 'node:path';
import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const TOOLBAR_ICON_SOURCE = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'const DefaultButton = ({ label, children }: { label: string; children?: React.ReactNode }) => (',
    '  <View testID={`btn-${label}`}>{children}</View>',
    ');',
    'const DefaultIcon = ({ name }: { name: string }) => <View testID={`icon-${name}`} />;',
    'export const ToolbarButton = ({',
    '  button: ButtonContainer = DefaultButton,',
    '  icon: IconContainer = DefaultIcon,',
    '  label,',
    '  children,',
    '}: {',
    '  button?: React.ComponentType<{ label: string; children?: React.ReactNode }>;',
    '  icon?: React.ComponentType<{ name: string }>;',
    '  label: string;',
    '  children?: React.ReactNode;',
    '}) => (',
    '  <ButtonContainer label={label}>',
    '    {children ?? <IconContainer name={label} />}',
    '  </ButtonContainer>',
    ');',
    'export const App = () => (',
    '  <View testID="root">',
    '    <ToolbarButton label="fallback" />',
    '    <ToolbarButton label="hidden">',
    '      <View testID="given" />',
    '    </ToolbarButton>',
    '  </View>',
    ');',
  ].join('\n'),
};

const DONE_SOURCE = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { Text, View } from 'react-native';",
    'export const Done = ({',
    '  children,',
    '  text,',
    '}: {',
    '  children?: React.ReactNode;',
    '  text?: string;',
    '}) => <Text>{children ?? text ?? "Done"}</Text>;',
    'export const App = () => (',
    '  <View testID="root">',
    '    <Done />',
    '    <Done text="Save" />',
    '    <Done text="hidden">Close</Done>',
    '  </View>',
    ');',
  ].join('\n'),
};

async function mountApp(
  outDir: string,
  entryOut: string,
  rootTag: number,
  check: (live: ReturnType<typeof createLiveTree>) => void,
) {
  const { App }: { App: Component } = await import(
    /* @vite-ignore */ join(outDir, entryOut)
  );
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  try {
    mount(rootTag, App);
    await new Promise(resolve => setTimeout(resolve, 0));
    check(live);
  } finally {
    unmount(rootTag);
  }
}

describe('Svelte nullish child projection', () => {
  it('ports, typechecks, and renders children ?? <IconContainer /> preserving branch semantics', async () => {
    const ported = portSource(
      'svelte-nullish-children-jsx',
      TOOLBAR_ICON_SOURCE,
      PORT_TARGET.svelte,
    );

    expect(statusOf(ported, 'ToolbarButton')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);

    await mountApp(ported.outDir, ported.entryOut, 90_961, live => {
      const root = live.appRoot();
      const shown = (id: string) =>
        live.findLive(root, node => node.props.testID === id);
      expect(shown('icon-fallback')).toBeDefined();
      expect(shown('given')).toBeDefined();
      expect(shown('icon-hidden')).toBeUndefined();
    });
  });

  it('ports, typechecks, and renders chained children ?? text ?? "Done" preserving branch semantics', async () => {
    const ported = portSource(
      'svelte-nullish-children-chain',
      DONE_SOURCE,
      PORT_TARGET.svelte,
    );

    expect(statusOf(ported, 'Done')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);

    await mountApp(ported.outDir, ported.entryOut, 90_962, live => {
      const root = live.appRoot();
      const shown = (text: string) =>
        live.findLive(root, node => node.props.text === text);
      expect(shown('Done')).toBeDefined();
      expect(shown('Save')).toBeDefined();
      expect(shown('Close')).toBeDefined();
      expect(shown('hidden')).toBeUndefined();
    });
  });
});
