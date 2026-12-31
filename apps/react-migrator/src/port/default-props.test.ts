// React uses a class's `defaultProps` for an `undefined` prop, as a destructured default does
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineComponent, h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const CARD = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  'type IProps = { title?: string; mode?: string };',
  "const MODE = 'dialog';",
  'export class Card extends React.Component<IProps> {',
  "  static defaultProps = { title: 'none', mode: MODE };",
  '  render() {',
  '    return <Text accessibilityLabel={this.props.mode}>{this.props.title}</Text>;',
  '  }',
  '}',
].join('\n');

const SHARED = CARD.replace(
  "static defaultProps = { title: 'none', mode: MODE };",
  'static defaultProps = DEFAULTS;',
).replace("const MODE = 'dialog';", "const DEFAULTS = { title: 'none' };");

const IMPORTED = SHARED.replace(
  "const DEFAULTS = { title: 'none' };",
  "import { DEFAULTS } from './defaults';",
);
const DEFAULTS_FILE = "export const DEFAULTS = { title: 'none' };";

// The class hands all its props on, so the default has to travel with them
const SPREAD = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  'type IProps = { accessibilityLabel?: string; testID?: string };',
  'export class Card extends React.Component<IProps> {',
  "  static defaultProps = { accessibilityLabel: 'none' };",
  '  render() {',
  '    return <Text {...this.props} />;',
  '  }',
  '}',
].join('\n');

const SPREAD_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

// A required prop written as `undefined` in the defaults: a default that does nothing
const UNSET = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { source: string };',
  'export class Card extends React.Component<IProps> {',
  '  static defaultProps = { source: undefined };',
  '  render() {',
  '    return <View accessibilityLabel={this.props.source} />;',
  '  }',
  '}',
].join('\n');

describe.each(SPREAD_TARGETS)(
  'an `undefined` class default, in a %s port',
  target => {
    it('writes no default, which the prop type would refuse', () => {
      const ported = portSource(
        `default-props-unset-${target}`,
        { 'index.tsx': UNSET },
        target,
      );

      expect(statusOf(ported, 'Card')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

describe.each(SPREAD_TARGETS)(
  'class defaults beside a spread, in a %s port',
  target => {
    it('port and pass tsc', () => {
      const ported = portSource(
        `default-props-spread-${target}`,
        { 'index.tsx': SPREAD },
        target,
      );

      expect(statusOf(ported, 'Card')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

const ROOT_TAG = 90_680;
const run = portSource(
  'default-props-spread-run',
  { 'index.tsx': SPREAD },
  PORT_TARGET.vueSfc,
);
const port: { Card: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const fabric = installRecordingFabric();

describe('class defaults beside a spread, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  const labelOf = async (props: Record<string, string>): Promise<unknown> => {
    mount(ROOT_TAG, defineComponent({ render: () => h(port.Card, props) }));
    await nextTick();
    return fabric.find(node => node.props.testID === props.testID)?.props
      .accessibilityLabel;
  };

  it('gives the default where the caller passes none', async () => {
    expect(await labelOf({ testID: 'bare' })).toBe('none');
  });

  it('gives what the caller passes', async () => {
    expect(await labelOf({ testID: 'named', accessibilityLabel: 'own' })).toBe(
      'own',
    );
  });
});

const TARGETS = [PORT_TARGET.vueSfc, PORT_TARGET.svelte];

describe.each(TARGETS)(
  '`static defaultProps` of a class, in a %s port',
  target => {
    it('becomes the defaults of the destructured props', () => {
      const { outDir } = portSource(
        `default-props-${target}`,
        { 'index.tsx': CARD },
        target,
      );
      const extension = target === PORT_TARGET.svelte ? '.svelte' : '.vue';
      const component = readFileSync(join(outDir, `Card${extension}`), 'utf8');

      expect(component).toContain("title = 'none'");
      expect(component).toContain('mode = MODE');
      expect(typecheckPort(outDir, target)).toEqual([]);
    });

    it('is read from a constant of the module', () => {
      const { outDir } = portSource(
        `default-props-shared-${target}`,
        { 'index.tsx': SHARED },
        target,
      );
      const extension = target === PORT_TARGET.svelte ? '.svelte' : '.vue';

      expect(readFileSync(join(outDir, `Card${extension}`), 'utf8')).toContain(
        "title = 'none'",
      );
      expect(typecheckPort(outDir, target)).toEqual([]);
    });

    // The keys of an imported object are not read here, so the class is refused over losing them
    it('is refused where the object comes from another file', () => {
      const files = { 'index.tsx': IMPORTED, 'defaults.ts': DEFAULTS_FILE };
      const ported = portSource(
        `default-props-imported-${target}`,
        files,
        target,
      );

      expect(statusOf(ported, 'Card')).toContain('defaultProps');
    });
  },
);
