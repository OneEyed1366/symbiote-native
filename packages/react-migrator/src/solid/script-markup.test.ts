// A Solid port draws the host views of every JSX, and a root that chooses keeps choosing
import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const SOURCE = [
  "import { useState } from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { text?: string };',
  'export const Helper = (props: IProps) => {',
  '  function renderIt() {',
  '    return <View testID="helper" accessibilityLabel={props.text} />;',
  '  }',
  '  return <View>{renderIt()}</View>;',
  '};',
  'export const Chosen = (props: IProps) => {',
  '  return props.text ? <View testID="chosen" /> : null;',
  '};',
  'export function Parent() {',
  '  const [text, setText] = useState<string>();',
  '  return (',
  '    <View testID="parent" onLayout={() => setText(\'a\')}>',
  '      <Helper text={text} />',
  '      <Chosen text={text} />',
  '    </View>',
  '  );',
  '}',
].join('\n');

// The method's step throws on the very input the render keeps away from it
const CLASS = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export class Parsed extends React.Component<{ text?: string }> {',
  '  private renderParsed() {',
  "    const parsed = String(JSON.parse(this.props.text ?? ''));",
  '    return <View testID="parsed" accessibilityLabel={parsed} />;',
  '  }',
  '  render() {',
  '    return this.props.text ? this.renderParsed() : null;',
  '  }',
  '}',
].join('\n');

const CLASS_TAG = 90_731;
const ROOT_TAG = 90_730;
const fabric = installRecordingFabric();
const ported = portSource(
  'script-markup-solid',
  { 'index.tsx': SOURCE },
  PORT_TARGET.solid,
);
const port: { Parent: () => JSX.Element } = await import(
  /* @vite-ignore */ join(ported.outDir, 'index.tsx')
);
const classPort = portSource(
  'class-skip-solid',
  { 'index.tsx': CLASS },
  PORT_TARGET.solid,
);
const built: { Parsed: () => JSX.Element } = await import(
  /* @vite-ignore */ join(classPort.outDir, 'index.tsx')
);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const find = (testID: string) =>
  fabric.find(node => node.props.testID === testID);

describe('a method of a class behind a condition, in a Solid port', () => {
  afterEach(() => unmount(CLASS_TAG));

  it('does not run its steps where the render skips it', async () => {
    mount(CLASS_TAG, built.Parsed);
    await tick();

    expect(find('parsed')).toBeUndefined();
  });
});

describe('markup of a Solid port, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('follows the prop in a helper and in a root that chooses', async () => {
    mount(ROOT_TAG, port.Parent);
    await tick();

    expect(find('helper')).toBeDefined();
    expect(find('chosen')).toBeUndefined();

    fabric.fireEvent(Object(find('parent')?.instanceHandle), 'topLayout', {});
    await tick();

    expect(find('helper')?.props.accessibilityLabel).toBe('a');
    expect(find('chosen')).toBeDefined();
  });
});
