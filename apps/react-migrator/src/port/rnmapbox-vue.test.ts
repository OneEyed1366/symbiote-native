import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { dirname, join } from 'node:path';
import { addedErrors, typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it('initializes Vue TSX class statics at runtime', async () => {
  const ported = portSource(
    'vue-class-static-runtime',
    {
      'index.tsx': `import React from 'react';
import { View } from 'react-native';
export default class Images extends React.PureComponent {
  static NATIVE_ASSETS_KEY = 'assets';
  render() { return <View />; }
}
export const key = Images.NATIVE_ASSETS_KEY;`,
    },
    PORT_TARGET.vueTsx,
  );
  const module = await import(/* @vite-ignore */ `${ported.outDir}/index.tsx`);
  expect(module.default.NATIVE_ASSETS_KEY).toBe('assets');
});

describe.each([PORT_TARGET.vueTsx, PORT_TARGET.vueSfc])(
  '%s rnmapbox patterns',
  target => {
    it('preserves exported class statics for consumers', () => {
      const ported = portSource(
        'vue-class-static',
        {
          'index.tsx': `import React from 'react';
import { View } from 'react-native';
export class Images extends React.PureComponent {
  static NATIVE_ASSETS_KEY = 'assets';
  render() { return <View />; }
}
export { key } from './consumer';`,
          'consumer.ts': `import { Images } from './index';
export const key: string = Images.NATIVE_ASSETS_KEY;`,
        },
        target,
      );
      expect(
        ported.entries.filter(entry => entry.status === 'refused'),
      ).toEqual([]);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('preserves generic and event types on class methods', () => {
      const ported = portSource(
        'vue-class-method-types',
        {
          'index.tsx': `import React from 'react';
import { View } from 'react-native';
export class Example extends React.PureComponent {
  decode<T>(value: T): T { return value; }
  onEvent(event: { value: string }) { return this.decode(event.value); }
  render() { return <View testID={this.onEvent({ value: 'ok' })} />; }
}`,
        },
        target,
      );
      expect(
        ported.entries.filter(entry => entry.status === 'refused'),
      ).toEqual([]);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('preserves a class callback event imported from React', () => {
      const ported = portSource(
        'vue-class-event',
        {
          'index.tsx': `import React, { type SyntheticEvent } from 'react';
import { View } from 'react-native';
export class Example extends React.PureComponent {
  onEvent(event: SyntheticEvent<Element, { payload: string }>) { return event.nativeEvent.payload; }
  render() { return <View testID={String(this.onEvent)} />; }
}`,
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('accepts arrays of nullable children after a guard', () => {
      const ported = portSource(
        'vue-child-arrays',
        {
          'index.tsx': `import React from 'react';
export function childrenList(children: React.ReactNode) {
  if (!children) return null;
  let found: (typeof children)[] | null = null;
  if (!Array.isArray(children)) found = [children];
  else found = children;
  return found.filter(child => !!child);
}`,
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('forwards component props to a host view', () => {
      const ported = portSource(
        'vue-forward-attrs',
        {
          'index.tsx': `import React from 'react';
import { View, type ViewProps } from 'react-native';
type Props = ViewProps & { title: string; custom?: string };
export class Example extends React.PureComponent<Props> {
  renderCustom() { return <View {...this.props} style={this.props.style}>{this.props.children}</View>; }
  render() { return this.props.children ? this.renderCustom() : <View testID={this.props.title} />; }
}`,
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('keeps local enum types in component callbacks', () => {
      const ported = portSource(
        'vue-enum-types',
        {
          'index.tsx': `import React from 'react';
import { View } from 'react-native';
export enum Mode { Follow = 'follow' }
export function Example() {
  const callback = (event: { mode: Mode }) => event.mode;
  return <View testID={String(callback)} />;
}`,
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('does not add errors to a derived value with an upstream type error', () => {
      const ported = portSource(
        'vue-derived-upstream-error',
        {
          'index.tsx': `import React, { useState } from 'react';
import { View } from 'react-native';
type Data = { layers?: string[] };
export function Style(props: { json: Data | URL }) {
  const [fetched] = useState({});
  const json: Data = typeof props.json === 'object' ? props.json : fetched;
  return <View testID={String(json.layers?.length)} />;
}`,
        },
        target,
      );
      const source = join(dirname(ported.outDir), 'in');
      const base = typecheckPort(source, PORT_TARGET.react);
      expect(addedErrors(typecheckPort(ported.outDir, target), base)).toEqual(
        [],
      );
    });

    it('preserves contextual types for derived values', () => {
      const ported = portSource(
        'vue-derived-type',
        {
          'index.tsx': `import React, { useState } from 'react';
import { View } from 'react-native';
type Data = { layers?: string[] };
type Props = { json: Data | string };
export function Style(props: Props) {
  const [fetched] = useState({});
  const json: Data = typeof props.json === 'object' ? props.json : fetched;
  return <View testID={String(json.layers?.length)} />;
}`,
        },
        target,
      );
      expect(
        ported.entries.filter(entry => entry.status === 'refused'),
      ).toEqual([]);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
