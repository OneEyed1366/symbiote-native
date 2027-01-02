import '@angular/compiler';
import { NgComponentOutlet } from '@angular/common';
import { Component, signal } from '@angular/core';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../slow-compile.fixture';
import { buildAngularPort } from '../angular/aot-build';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it('combines a projected text color with an existing style array', () => {
  const port = portSource(
    'angular-text-style-array',
    {
      'index.ts': `
    import type { TextProps as Label, TextStyle } from 'react-native';
    export function label(color: TextStyle['color'], style: Label['style']): Label {
      return { selectable: false, style: [{ color }, style] };
    }
  `,
    },
    PORT_TARGET.angular,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});

it('keeps independent text factories and updates their inputs under AOT', async () => {
  const port = portSource(
    'angular-named-factory',
    {
      'index.tsx': `
    import React, { forwardRef, type Ref, useEffect } from 'react';
    import { Text } from 'react-native';
    type Props = { name: string; innerRef?: Ref<Text> };
    export type Icon = React.FC<Props> & { lookup: (name: string) => string };
    export function makeGlyph(lookup: (name: string) => string): Icon {
      const Glyph = ({ name, innerRef }: Props) => {
        const [ready, setReady] = React.useState(false);
        const text = ready ? lookup(name) : 'loading';
        useEffect(() => { setReady(true); }, []);
        return <Text ref={innerRef} testID={name}>{text}</Text>;
      };
      const Wrapper = forwardRef<Text, Props>((props, ref) => <Glyph innerRef={ref} {...props} />);
      return Object.assign(Wrapper, { lookup });
    }
  `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'makeGlyph')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, [port.entryOut], dir);
  const { makeGlyph } = await import(/* @vite-ignore */ `${dir}/index.js`);
  const name = signal('a');
  const innerRef = vi.fn();
  @Component({
    selector: 'glyph-pair',
    imports: [NgComponentOutlet],
    template: `
      <ng-container
        [ngComponentOutlet]="first.component"
        [ngComponentOutletInputs]="first.inputs(props())"
      />
      <ng-container
        [ngComponentOutlet]="last.component"
        [ngComponentOutletInputs]="last.inputs({ name: 'c' })"
      />
    `,
  })
  class Pair {
    readonly first = makeGlyph((key: string) => key.toUpperCase());
    readonly last = makeGlyph((key: string) => key + '!');
    readonly props = () => ({ name: name(), innerRef });
  }
  registerComposedComponent('glyph-pair');
  const live = createLiveTree(installRecordingFabric());
  const root = 90_885;
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  mount(root, Pair);
  try {
    await settle();
    expect(live.texts(live.appRoot())).toEqual(['A', 'c!']);
    const first = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'a',
    );
    expect(first).toBeDefined();
    name.set('b');
    await settle();
    expect(live.texts(live.appRoot())).toEqual(['B', 'c!']);
    expect(innerRef.mock.calls).toEqual([[first?.handle]]);
  } finally {
    unmount(root);
  }
  expect(innerRef).toHaveBeenLastCalledWith(null);
});
