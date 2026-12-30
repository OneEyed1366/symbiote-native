import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component } from '@angular/core';
import {
  SYMBIOTE_ELEMENTS,
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('ports a kept class that provides context to a child', () => {
  const port = portSource(
    'angular-class-context-provider',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      const Context = React.createContext('fallback');
      class Base extends React.Component<{ children?: React.ReactNode }> {}
      export class Provider extends Base {
        render() { return <Context.Provider value="provided"><View>{this.props.children}</View></Context.Provider>; }
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Provider')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('renders children into a portal container', () => {
  const port = portSource(
    'angular-dom-portal',
    {
      'index.tsx': `
      import React from 'react';
      import { createPortal } from 'react-dom';
      export function Marker({ container, children }: { container: HTMLElement; children?: React.ReactNode }) {
        return createPortal(<div>{children}</div>, container);
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Marker')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});

it('checks a single projected child while creating a portal', () => {
  const port = portSource(
    'angular-portal-child-check',
    {
      'index.tsx': `
      import React from 'react';
      import { createPortal } from 'react-dom';
      export function Marker(props: { container: HTMLElement; children?: React.ReactElement }) {
        const present = React.useMemo(() => React.isValidElement(props.children), []);
        return createPortal(<div data-present={present}>{props.children}</div>, props.container);
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Marker')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('projects portal children while a forwarded props copy is destructured', () => {
  const port = portSource(
    'angular-portal-forwarded-copy',
    {
      'index.tsx': `
      import React, { forwardRef, useEffect } from 'react';
      import { createPortal } from 'react-dom';
      export const Marker = forwardRef<HTMLDivElement, { container: HTMLElement; zoom: number; children?: React.ReactNode }>((props, ref) => {
        useEffect(() => { const { zoom } = props; console.log(zoom); }, [props.zoom]);
        return createPortal(<div ref={ref}>{props.children}</div>, props.container);
      });
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Marker')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('exposes an object created for a portal through an imperative handle', () => {
  const port = portSource(
    'angular-portal-handle',
    {
      'index.tsx': `
      import React, { forwardRef, useImperativeHandle, useMemo } from 'react';
      import { createPortal } from 'react-dom';
      export const Marker = forwardRef<HTMLDivElement, { children?: React.ReactNode }>((props, ref) => {
        const container = useMemo(() => document.createElement('div'), []);
        useImperativeHandle(ref, () => container, []);
        return createPortal(<div>{props.children}</div>, container);
      });
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Marker')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('checks named required props without reading projected children', () => {
  const port = portSource(
    'angular-children-required-check',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import check from './check';
      export class Point extends React.PureComponent<{ id: string; children?: React.ReactNode }> {
        constructor(props: { id: string; children?: React.ReactNode }) { super(props); check('Point', props, ['id']); }
        render() { return <View>{this.props.children}</View>; }
      }
    `,
      'check.ts': `export default function check(tag: string, props: Record<string, unknown>, required: string[]) {
      for (const key of required) { if (props[key] === undefined) console.error(tag); }
    }`,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Point')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('refuses a required-key helper that also reads children', () => {
  const port = portSource(
    'angular-children-required-check-read',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      import check from './check';
      export class Point extends React.PureComponent<{ id: string; children?: React.ReactNode }> {
        constructor(props: { id: string; children?: React.ReactNode }) { super(props); check('Point', props, ['id']); }
        render() { return <View>{this.props.children}</View>; }
      }
    `,
      'check.ts': `export default function check(tag: string, props: Record<string, unknown>, required: string[]) {
      for (const key of required) { if (props[key] === undefined) console.error(tag); }
      console.log(props.children);
    }`,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Point')).toBe(
    'children used outside the content of the view',
  );
});
it('validates projected children by component type and still projects them', () => {
  const port = portSource(
    'angular-class-child-validation',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      export function Image() { return <View />; }
      function isImage(child: React.ReactNode) {
        return React.isValidElement(child) && child.type === Image;
      }
      export class Images extends React.PureComponent<{ children?: React.ReactNode }> {
        render() {
          const { children } = this.props;
          if (children) {
            const wrong = React.Children.toArray(children).find(child => !isImage(child));
            if (wrong) console.error('invalid child');
          }
          return <View>{this.props.children}</View>;
        }
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Images')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});

it('renders the first callout separately from the other projected children', async () => {
  const port = portSource(
    'angular-class-child-partition',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      export function Callout() { return <View testID="callout" />; }
      export class PointAnnotation extends React.PureComponent<{ children?: React.ReactNode }> {
        render() {
          const children = React.Children.toArray(this.props.children);
          const callout = children.find(c => React.isValidElement(c) && c.type === Callout);
          const content = children.filter(c => c !== callout);
          return <View><View>{content}</View>{callout}</View>;
        }
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'PointAnnotation')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
  const output = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], output);
  const { PointAnnotation, Callout } = await import(
    /* @vite-ignore */ `${output}/index.js`
  );
  @Component({
    selector: 'class-partition-host',
    standalone: true,
    imports: [PointAnnotation, Callout, SYMBIOTE_ELEMENTS],
    template:
      '<PointAnnotation><view testID="content" /><Callout /></PointAnnotation>',
  })
  class Host {}
  registerComposedComponent('class-partition-host');
  const live = createLiveTree(installRecordingFabric());
  const root = 91_602;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const ids = live
      .findAllLive(
        live.appRoot(),
        node => typeof node.props.testID === 'string',
      )
      .map(node => node.props.testID);
    expect(ids).toContain('content');
    expect(ids).toContain('callout');
  } finally {
    unmount(root);
  }
});
