import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, signal } from '@angular/core';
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
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('projects children forwarded through a local props object', async () => {
  const port = portSource(
    'angular-forward-children-object',
    {
      'index.tsx': `
      import type { ReactNode } from 'react';
      import { View } from 'react-native';
      export function Frame({ name, children }: { name: string; children?: ReactNode }) {
        const nativeProps = { testID: name, children };
        return <View {...nativeProps} />;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(output).toContain('<ng-content');
  const aotDir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], aotDir);
  const { Frame } = (await import(/* @vite-ignore */ `${aotDir}/index.js`)) as {
    Frame: Parameters<typeof registerComposedComponent>[1];
  };
  const name = signal('first');
  @Component({
    selector: 'forwarded-children-host',
    standalone: true,
    imports: [Frame as never, SYMBIOTE_ELEMENTS],
    template: '<Frame [name]="name()"><view testID="child" /></Frame>',
  })
  class Host {
    readonly name = name;
  }
  registerComposedComponent('forwarded-children-host');
  const live = createLiveTree(installRecordingFabric());
  const ids = () =>
    live
      .findAllLive(
        live.appRoot(),
        node => typeof node.props.testID === 'string',
      )
      .map(node => node.props.testID);
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const root = 91_601;
  mount(root, Host);
  try {
    await tick();
    expect(ids()).toContain('first');
    expect(ids()).toContain('child');
    name.set('second');
    await tick();
    expect(ids()).toContain('second');
    expect(ids()).toContain('child');
  } finally {
    unmount(root);
  }
});

it('refuses to project a child overridden by a later spread', () => {
  const port = portSource(
    'angular-overridden-children-spread',
    {
      'index.tsx': `
      import type { ReactNode } from 'react';
      import { View } from 'react-native';
      export function Frame({ children, override }: { children?: ReactNode; override: object }) {
        const nativeProps = { children };
        return <View {...nativeProps} {...override} />;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe(
    'children used outside the content of the view',
  );
});

it('refuses to project a child when an earlier spread may also contain children', () => {
  const port = portSource(
    'angular-earlier-children-spread',
    {
      'index.tsx': `
      import type { ReactNode } from 'react';
      import { View } from 'react-native';
      export function Frame({ children, other }: { children?: ReactNode; other: object }) {
        const nativeProps = { children };
        return <View {...other} {...nativeProps} />;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe(
    'children used outside the content of the view',
  );
});

it('refuses a destructuring helper that reads children through arguments', () => {
  const port = portSource(
    'angular-children-helper-arguments',
    {
      'index.tsx': `
      import type { ReactNode } from 'react';
      import { View } from 'react-native';
      type Props = { mode?: string; children?: ReactNode };
      function inspect({ mode }: Props) { return arguments[0].children ? mode : ''; }
      export function Frame(props: Props) {
        return <View testID={inspect(props)}>{props.children}</View>;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe(
    'children used outside the content of the view',
  );
});

it('projects children while passing props to a local destructuring helper', () => {
  const port = portSource(
    'angular-children-destructured-helper',
    {
      'index.tsx': `
      import type { ReactNode } from 'react';
      import { View } from 'react-native';
      type Props = { url?: string; shape?: string; children?: ReactNode };
      function sourceData({ url, shape }: Props) { return url ?? shape ?? ''; }
      export function Frame(props: Props) {
        return <View testID={sourceData(props)}>{props.children}</View>;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(output).toContain('<ng-content');
  buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
});
