// `const { a, ...rest } = this.props` of a class: `rest` is every prop but those named
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// One spread takes the rest, the other every prop, `nativeID` with them
const BOTH = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { testID?: string; nativeID?: string };',
  'export class Both extends React.Component<IProps> {',
  '  render() {',
  '    const { nativeID, ...rest } = this.props;',
  '    return (',
  '      <>',
  '        <View {...rest} accessibilityLabel={nativeID} />',
  '        <View {...this.props} testID="whole" />',
  '      </>',
  '    );',
  '  }',
  '}',
].join('\n');

const BOTH_TAG = 90_721;
const both = portSource(
  'class-rest-both',
  { 'index.tsx': BOTH },
  PORT_TARGET.vueSfc,
);

describe('a class that takes the props both whole and in part', () => {
  afterEach(() => unmount(BOTH_TAG));

  it('passes tsc in a Solid port', () => {
    const solid = portSource(
      'class-rest-both-solid',
      { 'index.tsx': BOTH },
      PORT_TARGET.solid,
    );

    expect(typecheckPort(solid.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('hands every prop to the spread of all of them', async () => {
    expect(statusOf(both, 'Both')).toBe('ported');
    const built: { Both: Component } = await import(
      /* @vite-ignore */ `${both.outDir}/index.ts`
    );
    mount(
      BOTH_TAG,
      defineComponent({ render: () => h(built.Both, { nativeID: 'n' }) }),
    );
    await nextTick();
    const node = fabric.find(each => each.props.testID === 'whole');

    expect(node?.props.nativeID).toBe('n');
  });
});

// The render takes the props apart twice, `hidden` both times
const BOX = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = {',
  '  testID?: string;',
  '  accessibilityLabel?: string;',
  '  accessibilityHint?: string;',
  '  hidden?: boolean;',
  '};',
  'export class Box extends React.Component<IProps> {',
  "  static defaultProps = { accessibilityHint: 'held' };",
  '  private renderBox() {',
  '    const { testID: id } = this.props;',
  '    const { hidden, accessibilityLabel, ...rest } = this.props;',
  '    const shown = hidden ? id : accessibilityLabel;',
  '    return <View {...rest} accessibilityLabel={shown} />;',
  '  }',
  '  render() {',
  '    return this.renderBox();',
  '  }',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)(
  'the rest of the props of a class, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `class-rest-${target}`,
        { 'index.tsx': BOX },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const ROOT_TAG = 90_720;
const run = portSource(
  'class-rest-run',
  { 'index.tsx': BOX },
  PORT_TARGET.vueSfc,
);
const port: { Box: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();

describe('the rest of the props of a class, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('hands on the others with their defaults, and not those named', async () => {
    const props = {
      testID: 'rest-box',
      accessibilityLabel: 'a',
      hidden: false,
    };
    mount(ROOT_TAG, defineComponent({ render: () => h(port.Box, props) }));
    await nextTick();
    const node = fabric.find(each => each.props.testID === 'rest-box');

    expect(node?.props.accessibilityLabel).toBe('a');
    expect(node?.props.accessibilityHint).toBe('held');
    expect(node?.props).not.toHaveProperty('hidden');
  });
});
