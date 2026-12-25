// Dynamic component props and derived locals used as JSX tags across targets
import { nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const PROP_TAG_SOURCE = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'const DefaultButton = ({ label, children }: { label: string; children?: React.ReactNode }) => (',
    '  <View testID={`btn-${label}`}>{children}</View>',
    ');',
    'const DefaultIcon = ({ name }: { name: string }) => <View testID={`icon-${name}`} />;',
    'export const Slot = ({',
    '  as: Tag,',
    '  label,',
    '}: {',
    '  as: React.ComponentType<{ label: string }>;',
    '  label: string;',
    '}) => <Tag label={label} />;',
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
  ].join('\n'),
};

const DERIVED_TAG_SOURCE = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { TouchableOpacity, View } from 'react-native';",
    'const seen: unknown[] = [];',
    'function record(component: unknown) {',
    '  seen.push(component);',
    '}',
    'export const ToggleButton = ({',
    '  disabled,',
    '  children,',
    '}: {',
    '  disabled?: boolean;',
    '  children?: React.ReactNode;',
    '}) => {',
    '  const Container = disabled',
    '    ? (View as unknown as typeof TouchableOpacity)',
    '    : TouchableOpacity;',
    '  return <Container testID="container">{children}</Container>;',
    '};',
    'export const CheckedDetector = ({',
    '  useAlt,',
    '  children,',
    '}: {',
    '  useAlt: boolean;',
    '  children?: React.ReactNode;',
    '}) => {',
    '  const DetectorComponent = useAlt ? View : TouchableOpacity;',
    '  record(DetectorComponent);',
    '  return <DetectorComponent testID="detector">{children}</DetectorComponent>;',
    '};',
  ].join('\n'),
};

const RUNTIME_SOURCE = {
  'index.tsx': [
    "import * as React from 'react';",
    "import { useState } from 'react';",
    "import { View } from 'react-native';",
    'const CompA = ({ tag }: { tag: string }) => <View testID={`a-${tag}`} />;',
    'const CompB = ({ tag }: { tag: string }) => <View testID={`b-${tag}`} />;',
    'const PropHost = ({',
    '  as: Tag = CompA,',
    '  tag,',
    '}: {',
    '  as?: React.ComponentType<{ tag: string }>;',
    '  tag: string;',
    '}) => <Tag tag={tag} />;',
    'const DerivedHost = ({ useB, tag }: { useB: boolean; tag: string }) => {',
    '  const Container = useB ? CompB : CompA;',
    '  return <Container tag={tag} />;',
    '};',
    'export const Parent = () => {',
    '  const [useB, setUseB] = useState(false);',
    '  return (',
    '    <View testID="parent" onLayout={() => setUseB(true)}>',
    '      <PropHost as={useB ? CompB : CompA} tag="prop" />',
    '      <DerivedHost useB={useB} tag="derived" />',
    '    </View>',
    '  );',
    '};',
  ].join('\n'),
};

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.react,
] as const;

describe('dynamic JSX tags from props and derived locals', () => {
  it.each(TARGETS)(
    'ports and typechecks component props used as JSX tags in %s',
    target => {
      const ported = portSource(
        `dynamic-jsx-prop/${target}`,
        PROP_TAG_SOURCE,
        target,
      );

      expect(statusOf(ported, 'Slot')).toBe('ported');
      expect(statusOf(ported, 'ToolbarButton')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(TARGETS)(
    'ports and typechecks derived locals used as JSX tags in %s',
    target => {
      const ported = portSource(
        `dynamic-jsx-derived/${target}`,
        DERIVED_TAG_SOURCE,
        target,
      );

      expect(statusOf(ported, 'ToggleButton')).toBe('ported');
      expect(statusOf(ported, 'CheckedDetector')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
});

const ROOT_TAG = 90_941;
const fabric = installRecordingFabric();

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'dynamic JSX tags at run time in %s',
  target => {
    afterEach(() => unmount(ROOT_TAG));

    it('switches the rendered component when prop or derived tag changes', async () => {
      const ported = portSource(
        `dynamic-jsx-runtime/${target}`,
        RUNTIME_SOURCE,
        target,
      );
      expect(statusOf(ported, 'Parent')).toBe('ported');
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Parent: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      fabric.reset();

      mount(ROOT_TAG, port.Parent);
      await nextTick();
      const before = [
        fabric.find(node => node.props.testID === 'a-prop') !== undefined,
        fabric.find(node => node.props.testID === 'a-derived') !== undefined,
      ];

      const parent = fabric.find(node => node.props.testID === 'parent');
      fabric.fireEvent(Object(parent?.instanceHandle), 'topLayout', {});
      await nextTick();
      const after = [
        fabric.find(node => node.props.testID === 'b-prop') !== undefined,
        fabric.find(node => node.props.testID === 'b-derived') !== undefined,
      ];

      expect([before, after]).toEqual([
        [true, true],
        [true, true],
      ]);
    });
  },
);
