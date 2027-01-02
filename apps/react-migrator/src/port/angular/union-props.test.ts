import '@angular/compiler';
import '../../slow-compile.fixture';
import { writeFileSync } from 'node:fs';
import { Component, signal } from '@angular/core';
import { expect, it } from 'vitest';
import {
  mount,
  registerComposedComponent,
  SYMBIOTE_ELEMENTS,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const files = {
  'types.ts': `
    import type { ReactNode } from 'react';
    export class BaseGesture {}
    export class ComposedGesture {}
    interface Common { children?: ReactNode; label?: string; observe?: (gesture: unknown) => string }
    export interface NativeProps<T> extends Common { gesture: T; nativeTag?: string }
    export interface LegacyProps extends Common { gesture: BaseGesture | ComposedGesture; legacyTag?: string }
  `,
  'views.tsx': `
    import { View } from 'react-native';
    import type { NativeProps, LegacyProps } from './types';
    export function Legacy({ children, gesture, observe, label, legacyTag }: LegacyProps) {
      return <View accessibilityLabel={observe?.(gesture)} accessibilityHint={legacyTag} testID={'legacy-' + label}>{children}</View>;
    }
    export function Native<T>({ children, gesture, observe, label, nativeTag }: NativeProps<T>) {
      return <View accessibilityLabel={observe?.(gesture)} accessibilityHint={nativeTag} testID={'native-' + label}>{children}</View>;
    }
  `,
  'index.tsx': `
    import { BaseGesture, ComposedGesture } from './types';
    import type { NativeProps, LegacyProps } from './types';
    import { Legacy, Native } from './views';
    export function Detector<T>(props: NativeProps<T> | LegacyProps) {
      if (props.gesture instanceof ComposedGesture || props.gesture instanceof BaseGesture) {
        return <Legacy {...(props as LegacyProps)} />;
      }
      return <Native {...(props as NativeProps<T>)} />;
    }
  `,
};

it('routes a union of props to the matching component and projects children once', async () => {
  const port = portSource('angular-union-props', files, PORT_TARGET.angular);
  expect(statusOf(port, 'Detector')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], dir);
  const { Detector } = await import(/* @vite-ignore */ `${dir}/index.js`);
  const { BaseGesture, ComposedGesture } = await import(
    /* @vite-ignore */ `${dir}/types.js`
  );
  const observed = new WeakMap<object, string>();
  const observe = (value: unknown) =>
    typeof value === 'object' && value !== null
      ? (observed.get(value) ?? 'unknown')
      : 'not-object';
  const gesture = signal<object>({});
  const label = signal('a');
  @Component({
    selector: 'union-app',
    imports: [Detector, SYMBIOTE_ELEMENTS],
    template:
      '<Detector [gesture]="gesture()" [label]="label()" [observe]="observe" [nativeTag]="\'n-tag\'" [legacyTag]="\'l-tag\'"><view testID="child" /></Detector>',
  })
  class App {
    readonly gesture = gesture;
    readonly label = label;
    readonly observe = observe;
  }
  registerComposedComponent('union-app');
  const live = createLiveTree(installRecordingFabric());
  const root = 90_973;
  mount(root, App);
  try {
    const cases: {
      value: object;
      name: string;
      id: string;
      tag: string;
      hint: string;
    }[] = [
      { value: {}, name: 'a', id: 'native-a', tag: 'g1', hint: 'n-tag' },
      {
        value: new BaseGesture(),
        name: 'b',
        id: 'legacy-b',
        tag: 'g2',
        hint: 'l-tag',
      },
      {
        value: new ComposedGesture(),
        name: 'c',
        id: 'legacy-c',
        tag: 'g3',
        hint: 'l-tag',
      },
      { value: {}, name: 'd', id: 'native-d', tag: 'g4', hint: 'n-tag' },
    ];
    for (const { value, name, id, tag, hint } of cases) {
      observed.set(value, tag);
      gesture.set(value);
      label.set(name);
      await new Promise(resolve => setTimeout(resolve, 0));
      const views = live.findAllLive(
        live.appRoot(),
        node => !!node.props.testID,
      );
      expect(views.map(view => view.props.testID)).toEqual([id, 'child']);
      expect(views[0]?.props.accessibilityLabel).toBe(tag);
      expect(views[0]?.props.accessibilityHint).toBe(hint);
    }
  } finally {
    unmount(root);
  }
});

it('rejects an invalid type bound to a disjoint union input under strict Angular AOT', () => {
  const port = portSource(
    'angular-union-props-invalid',
    files,
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Detector')).toBe('ported');
  writeFileSync(
    `${port.outDir}/invalid-usage.ts`,
    [
      "import { Component } from '@angular/core';",
      "import { Detector } from './index';",
      '@Component({',
      "  selector: 'bad-union-app',",
      '  standalone: true,',
      '  imports: [Detector],',
      '  template: \'<Detector [gesture]="{}" [nativeTag]="123" />\',',
      '})',
      'export class BadApp {}',
    ].join('\n'),
  );
  expect(() =>
    buildAngularPort(
      port.outDir,
      ['index.ts', 'invalid-usage.ts'],
      `${port.outDir}-aot`,
    ),
  ).toThrow(/Type 'number' is not assignable to type 'string'/);
});
