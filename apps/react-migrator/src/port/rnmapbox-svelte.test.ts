import '../slow-compile.fixture';
import { expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';

it('preserves class statics available to consumers', () => {
  const ported = portSource(
    'svelte-mapbox-static',
    {
      'index.tsx': `import React from 'react';
import { View } from 'react-native';
export class Images extends React.PureComponent {
  static NATIVE_ASSETS_KEY = 'assets';
  render() { return <View />; }
}
export const key = Images.NATIVE_ASSETS_KEY;`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});

it('preserves the declared type of derived values', () => {
  const ported = portSource(
    'svelte-mapbox-derived',
    {
      'index.tsx': `import React, { useState } from 'react';
import { View } from 'react-native';
type Data = { layers?: string[] };
export function Style(props: { json: Data | string }) {
  const [fetched] = useState({});
  const json: Data = typeof props.json === 'object' ? props.json : fetched;
  return <View testID={String(json.layers?.length)} />;
}`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});

it('accepts derived object values widened by empty state', () => {
  const ported = portSource(
    'svelte-mapbox-derived-url',
    {
      'index.ts': "export { Style } from './components/Style';",
      'components/Style.tsx': `import React, { useState } from 'react';
import { View } from 'react-native';
type Data = { layers?: string[] };
export function Style(props: { json: Data | URL }) {
  const [fetched] = useState({});
  const json: Data = typeof props.json === 'object' ? props.json : fetched;
  return <View testID={String(json.layers?.length)} />;
}`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});

it('keeps local types used only in template expressions', () => {
  const ported = portSource(
    'svelte-mapbox-template-type',
    {
      'index.tsx': `import React from 'react';
import { View } from 'react-native';
type Slot = 'top' | 'bottom';
export function Manager({ slot }: {slot: string}) { return <View testID={slot as Slot} />; }`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});

it('renders a registry slot only when its child is callable', () => {
  const ported = portSource(
    'svelte-mapbox-registry-slot',
    {
      'index.tsx': `import React from 'react';
import { View } from 'react-native';
export function Annotation({ children }: { children: React.ReactElement | [React.ReactElement, React.ReactElement] }) {
  const elements = React.Children.toArray(children);
  return <View>{elements}</View>;
}`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});

it('accepts forwarded element children in a ReactNode helper', () => {
  const ported = portSource(
    'svelte-mapbox-child-helper',
    {
      'helper.ts': `import React from 'react';
export function read(children: React.ReactNode) { return React.Children.count(children); }`,
      'index.ts': `import { read } from './helper';
import type { Snippet } from 'svelte';
declare const children: Snippet | { type: string | object; props: object; children?: unknown } | (Snippet | { type: string | object; props: object; children?: unknown })[] | undefined;
export const count = read(children);`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});
it('allows inspecting the type of children visited by forEach', () => {
  const ported = portSource(
    'svelte-mapbox-child-type',
    {
      'index.tsx': `import React from 'react';
import { View } from 'react-native';
export class Layer extends React.Component<{ children?: React.ReactNode }> {
  render() { React.Children.forEach(this.props.children, child => { if (child?.type === View) console.log(child); }); return <View />; }
}`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});
it('accepts an animated component with required props', () => {
  const ported = portSource(
    'svelte-mapbox-animated',
    {
      'index.ts': `import { Animated } from '@symbiote-native/svelte';
import type { Component } from 'svelte';
declare const Layer: Component<{ id: string }>;
export const AnimatedLayer = Animated.createAnimatedComponent(Layer);`,
    },
    'svelte',
  );
  expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
});
