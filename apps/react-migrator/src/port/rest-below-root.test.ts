// `{...rest}` reaches the element it is written on, under a wrapper or in one of two branches
import { readFileSync } from 'node:fs';
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';
import type { IPortTarget } from './targets';

const TYPE =
  'type IProps = { boxed?: boolean; testID?: string; accessibilityLabel?: string };';

const WRAPPED = [
  "import { View } from 'react-native';",
  TYPE,
  'export const Box = ({ boxed, ...rest }: IProps) => (',
  '  <View nativeID={boxed ? "on" : "off"}>',
  '    <View {...rest} />',
  '  </View>',
  ');',
].join('\n');

const BRANCHED = [
  "import { View } from 'react-native';",
  TYPE,
  'export const Box = ({ boxed, ...rest }: IProps) => {',
  '  if (boxed) return <View {...rest} nativeID="first" />;',
  '  return <View {...rest} nativeID="second" />;',
  '};',
].join('\n');

// A class lowers its rest to the name `props`, which a target may already use for its own
const CLASSED = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  TYPE,
  'export class Box extends React.Component<IProps> {',
  '  render() {',
  '    const { boxed, ...rest } = this.props;',
  '    return (',
  '      <View nativeID={boxed ? "on" : "off"}>',
  '        <View {...rest} />',
  '      </View>',
  '    );',
  '  }',
  '}',
].join('\n');

// Vue takes one `v-bind` without an argument, so a second spread has to join the first
const TWICE = [
  "import { View } from 'react-native';",
  TYPE,
  "const extra = { nativeID: 'extra' };",
  'export const Box = ({ boxed, ...rest }: IProps) => (',
  '  <View nativeID={boxed ? "on" : "off"}>',
  '    <View {...rest} accessibilityLabel="written" {...extra} />',
  '  </View>',
  ');',
].join('\n');

// Svelte takes any number of spreads, a child component included, and keeps each one
const PASSED_ON = [
  "import { View } from 'react-native';",
  TYPE,
  "const extra = { nativeID: 'extra' };",
  "const more = { accessibilityLabel: 'more' };",
  'const Inner = (props: IProps) => <View testID={props.testID} />;',
  'export const Box = ({ boxed, ...rest }: IProps) => (',
  '  <View nativeID={boxed ? "on" : "off"}>',
  '    <Inner {...rest} {...extra} {...more} />',
  '  </View>',
  ');',
].join('\n');

describe('three spreads on a child component of a svelte port', () => {
  it('keeps the rest beside the others', () => {
    const ported = portSource(
      'rest-child-svelte',
      { 'index.tsx': PASSED_ON },
      PORT_TARGET.svelte,
    );
    const written = readFileSync(`${ported.outDir}/Box.svelte`, 'utf8');

    expect(written).toContain('{...rest} {...extra} {...more}');
  });
});

const CASES = [
  ['wrapped', WRAPPED],
  ['branched', BRANCHED],
  ['classed', CLASSED],
  ['spread twice', TWICE],
] as const;
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(CASES)('a rest spread that is %s', (name, source) => {
  it.each(TARGETS)('is ported to %s and passes tsc', target => {
    const ported = portSource(
      `rest-${name}-${target}`,
      { 'index.tsx': source },
      target,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

const fabric = installRecordingFabric();

async function loadBox(
  name: string,
  source: string,
  target: IPortTarget,
): Promise<Component> {
  const ported = portSource(
    `rest-run-${name}/${target}`,
    { 'index.tsx': source },
    target,
  );
  const entry = target === PORT_TARGET.vueSfc ? 'index.ts' : 'index.tsx';
  const loaded: { Box: Component } = await import(
    /* @vite-ignore */ `${ported.outDir}/${entry}`
  );
  return loaded.Box;
}

const RUNS = await Promise.all(
  [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx].map(async target => ({
    target,
    Wrapped: await loadBox('wrapped', WRAPPED, target),
    Branched: await loadBox('branched', BRANCHED, target),
    Classed: await loadBox('classed', CLASSED, target),
    Twice: await loadBox('twice', TWICE, target),
  })),
);

const ROOT_TAG = 90_750;
const find = (testID: string) =>
  fabric.find(node => node.props.testID === testID);

describe.each(RUNS)('a rest spread below the root of a $target port', run => {
  afterEach(() => unmount(ROOT_TAG));

  it('gives the caller attributes to the inner element only', async () => {
    const testID = `inner-${run.target}`;
    const render = () => h(run.Wrapped, { testID, accessibilityLabel: 'a' });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(find(testID)?.props.accessibilityLabel).toBe('a');
    expect(find(testID)?.props).not.toHaveProperty('nativeID');
  });

  it('gives a class component rest to the inner element', async () => {
    const testID = `classed-${run.target}`;
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(run.Classed, { testID }) }),
    );
    await nextTick();

    expect(find(testID)).toBeDefined();
    expect(find(testID)?.props).not.toHaveProperty('nativeID');
  });

  it('keeps the written order of two spreads and the prop between them', async () => {
    const testID = `twice-${run.target}`;
    const render = () =>
      h(run.Twice, { testID, accessibilityLabel: 'a', nativeID: 'caller' });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(find(testID)?.props.accessibilityLabel).toBe('written');
    expect(find(testID)?.props.nativeID).toBe('extra');
  });

  it('gives them to whichever branch is drawn', async () => {
    const testID = `branch-${run.target}`;
    const boxed = ref(true);
    const render = () => h(run.Branched, { boxed: boxed.value, testID });
    mount(ROOT_TAG, defineComponent({ render }));
    await nextTick();

    expect(find(testID)?.props.nativeID).toBe('first');

    boxed.value = false;
    await nextTick();

    // `find` also holds the nodes already removed, so the new branch is looked up by both props
    const drawn = fabric.find(
      node => node.props.nativeID === 'second' && node.props.testID === testID,
    );
    expect(drawn).toBeDefined();
  });
});
