import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Component } from '@angular/core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_TAG = 1;
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('strict AOT and runtime inputs from TextProps and ComponentProps<typeof ...>', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
  });

  it('ports a TextProps component through strict AOT and passes TextProps inputs live', async () => {
    const port = portSource(
      'angular-text-props-aot',
      {
        'index.tsx': [
          "import type { TextProps as RNTextProps } from 'react-native';",
          "import { Text } from 'react-native';",
          'export const Label = ({ numberOfLines, ellipsizeMode, ...rest }: RNTextProps) => (',
          '  <Text numberOfLines={numberOfLines} ellipsizeMode={ellipsizeMode} {...rest} />',
          ');',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Label')).toBe('ported');
    const emitted = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(emitted).toContain('numberOfLines');
    expect(emitted).toContain('ellipsizeMode');
    expect(emitted).not.toMatch(/@Input\(\)\s+children\b/);

    const aotDir = `${port.outDir}-aot`;
    try {
      buildAngularPort(port.outDir, ['index.ts'], aotDir);
      const { Label } = (await import(
        /* @vite-ignore */ pathToFileURL(join(aotDir, 'index.js')).href
      )) as { Label: new () => Record<string, unknown> };

      const fabric = installRecordingFabric();
      const live = createLiveTree(fabric);
      fabric.reset();
      @Component({
        selector: 'TextPropsHost',
        standalone: true,
        imports: [Label],
        template: '<Label [numberOfLines]="2" [ellipsizeMode]="mode"></Label>',
      })
      class TextPropsHost {
        mode = 'tail';
      }

      mount(ROOT_TAG, TextPropsHost);
      await tick();
      await tick();
      const matches = live.findAllLive(
        live.appRoot(),
        node =>
          node.props.numberOfLines === 2 && node.props.ellipsizeMode === 'tail',
      );
      expect(matches).toHaveLength(1);
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });

  // [characterization - behavior not confirmed]
  // QUESTION: rewrite ComponentProps<typeof Inner> in Angular emit?
  it('resolves Omit<ComponentProps<typeof Inner>, ...> inputs while AOT still rejects verbatim typeof Inner', () => {
    const port = portSource(
      'angular-component-props-aot',
      {
        'index.tsx': [
          "import type * as React from 'react';",
          "import { Text, View } from 'react-native';",
          'type InnerProps = { title: string; hidden?: boolean; extra?: number };',
          'export const Inner = ({ title, extra }: InnerProps) => (',
          '  <View testID={String(extra ?? 0)}><Text>{title}</Text></View>',
          ');',
          "export const Outer = (props: Omit<React.ComponentProps<typeof Inner>, 'hidden'>) => (",
          '  <Inner {...props} />',
          ');',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'Outer')).toBe('ported');
    const emitted = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    const outerStart = emitted.indexOf('class Outer');
    expect(outerStart).toBeGreaterThan(-1);
    const outerClass = emitted.slice(outerStart);
    expect(outerClass).toContain('title');
    expect(outerClass).toContain('extra');
    expect(outerClass).not.toMatch(/@Input\(\)\s+hidden\b/);

    const aotDir = `${port.outDir}-aot`;
    try {
      expect(() => buildAngularPort(port.outDir, ['index.ts'], aotDir)).toThrow(
        /does not satisfy the constraint 'keyof IntrinsicElements \| JSXElementConstructor<any>'/,
      );
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });
});
