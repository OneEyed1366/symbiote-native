// A class method that only draws is part of the render, wherever the render calls it
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// The method and the render each have a local named `label`
const BOX = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { label?: string; boxed?: boolean };',
  'export class Box extends React.Component<IProps> {',
  '  private renderRow() {',
  "    const label = this.props.label ?? 'none';",
  '    return <View testID="row" accessibilityLabel={label} />;',
  '  }',
  '  render() {',
  "    const label = this.props.boxed ? 'boxed' : 'bare';",
  '    if (this.props.boxed) return <View testID={label}>{this.renderRow()}</View>;',
  '    return this.renderRow();',
  '  }',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)('a method that draws, in a %s port', target => {
  it('is ported and passes tsc', () => {
    const ported = portSource(
      `render-method-${target}`,
      { 'index.tsx': BOX },
      target,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

// The method's step throws on the very input the render keeps away from it
const skipping = (...render: string[]): string =>
  [
    "import * as React from 'react';",
    "import { View } from 'react-native';",
    'type IProps = { text?: string };',
    'export class Parsed extends React.Component<IProps> {',
    '  private renderParsed() {',
    "    const parsed = String(JSON.parse(this.props.text ?? ''));",
    '    return <View accessibilityLabel={parsed} />;',
    '  }',
    '  render() {',
    ...render,
    '  }',
    '}',
  ].join('\n');

const GUARDED = skipping(
  '    if (!this.props.text) return null;',
  '    return this.renderParsed();',
);

describe.each(TARGETS)(
  'a method with steps behind a guard, in a %s port',
  target => {
    it('is ported and passes tsc, its steps staying behind the guard', () => {
      const ported = portSource(
        `render-skip-guard-${target}`,
        { 'index.tsx': GUARDED },
        target,
      );

      expect(statusOf(ported, 'Parsed')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

// The method means the module's `label`, and the render has a `label` of its own
const CAPTURING = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  "const label = 'module';",
  'export class Named extends React.Component<{ on?: boolean }> {',
  '  private renderRow() {',
  '    return <View testID="named" accessibilityLabel={label} />;',
  '  }',
  '  render() {',
  "    const label = this.props.on ? 'on' : 'off';",
  '    return <View testID={label}>{this.renderRow()}</View>;',
  '  }',
  '}',
].join('\n');

const NAMED_TAG = 90_711;
const named = portSource(
  'render-capture',
  { 'index.tsx': CAPTURING },
  PORT_TARGET.vueSfc,
);

describe('a method that reads a name the render declares too', () => {
  afterEach(() => unmount(NAMED_TAG));

  it('keeps reading its own', async () => {
    const built: { Named: Component } = await import(
      /* @vite-ignore */ `${named.outDir}/index.ts`
    );
    mount(NAMED_TAG, defineComponent({ render: () => h(built.Named) }));
    await nextTick();
    const row = fabric.find(node => node.props.testID === 'named');

    expect(row?.props.accessibilityLabel).toBe('module');
  });
});

const ROOT_TAG = 90_710;
const run = portSource(
  'render-method-run',
  { 'index.tsx': BOX },
  PORT_TARGET.vueSfc,
);
const port: { Box: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();

describe('a method that draws, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('draws with the current props, inside the box and out of it', async () => {
    const boxed = ref(false);
    const render = () => h(port.Box, { label: 'a', boxed: boxed.value });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();
    const find = (testID: string) =>
      fabric.find(node => node.props.testID === testID);

    expect(find('row')?.props.accessibilityLabel).toBe('a');
    expect(find('boxed')).toBeUndefined();

    boxed.value = true;
    await nextTick();

    expect(find('boxed')).toBeDefined();
  });
});
