import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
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

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

const VARIABLE_SOURCE = `
  import { useState, type ReactNode } from 'react';
  import { View } from 'react-native';
  type State = { pressed: boolean };
  type Props = {
    testOnly_pressed?: boolean;
    showDebug?: boolean;
    children?: ReactNode | ((state: State) => ReactNode);
  };
  export function Action({ testOnly_pressed, showDebug, children }: Props) {
    const [pressedState] = useState(false);
    const displayPressed = testOnly_pressed ?? pressedState;
    const childrenProp =
      typeof children === 'function'
        ? children({ pressed: displayPressed })
        : children;
    return (
      <View testID="button">
        {childrenProp}
        {showDebug ? <View testID="debug" /> : null}
      </View>
    );
  }
`;

const INLINE_SOURCE = `
  import type { ReactNode } from 'react';
  import { View } from 'react-native';
  type Props = {
    active: boolean;
    children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  };
  export function InlineAction({ active, children }: Props) {
    return (
      <View testID="button">
        {typeof children === 'function' ? children({ pressed: active }) : children}
      </View>
    );
  }
`;

describe('Angular scoped render-prop children', () => {
  const fabric = installRecordingFabric();
  const root = 91_241;

  afterEach(() => {
    unmount(root);
    fabric.reset();
  });

  it('ports variable-bound childrenProp with strict AOT, typed TemplateRef, and reactive ordinary projection', async () => {
    const port = portSource(
      'angular-scoped-children-var',
      { 'index.tsx': VARIABLE_SOURCE },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Action')).toBe('ported');
    const generated = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(generated).toMatch(/TemplateRef<\{\s*\$implicit:/);
    expect(generated).not.toContain('TemplateRef<unknown>');
    expect(generated).toContain('ngTemplateOutletContext');
    expect(generated).toContain('<ng-content />');

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { Action } = await import(/* @vite-ignore */ `${aotDir}/index.js`);

    const pressed = signal<boolean | undefined>(false);
    const label = signal('ordinary-1');
    const showDebug = signal(false);

    @Component({
      selector: 'scoped-ordinary-host',
      imports: [Action, SYMBIOTE_ELEMENTS],
      template:
        '<Action [testOnly_pressed]="pressed()" [showDebug]="showDebug()"><view [testID]="label()" /></Action>',
    })
    class OrdinaryHost {
      readonly pressed = pressed;
      readonly label = label;
      readonly showDebug = showDebug;
    }

    registerComposedComponent('scoped-ordinary-host');
    mount(root, OrdinaryHost);
    await settle();

    const live = createLiveTree(fabric);
    const button = () =>
      live.findLive(live.appRoot(), node => node.props.testID === 'button');
    const firstChild = button()?.children[0];
    expect(firstChild?.props.testID).toBe('ordinary-1');

    // Dynamic update on the ordinary projected child keeps its identity
    label.set('ordinary-2');
    await settle();
    expect(button()?.children[0]?.props.testID).toBe('ordinary-2');
    expect(button()?.children[0]?.handle).toBe(firstChild?.handle);

    // Updating pressed state does not tear down ordinary projected content
    pressed.set(true);
    await settle();
    expect(button()?.children[0]?.props.testID).toBe('ordinary-2');
    expect(button()?.children[0]?.handle).toBe(firstChild?.handle);

    // Sibling element renders alongside ordinary projected child
    showDebug.set(true);
    await settle();
    expect(
      live.findLive(live.appRoot(), node => node.props.testID === 'debug'),
    ).toBeDefined();
  });

  it('passes reactive state to TemplateRef via $implicit and updates on state changes', async () => {
    const port = portSource(
      'angular-scoped-children-tpl',
      { 'index.tsx': VARIABLE_SOURCE },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Action')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { Action } = await import(/* @vite-ignore */ `${aotDir}/index.js`);

    const pressed = signal<boolean | undefined>(false);

    @Component({
      selector: 'scoped-template-host',
      imports: [Action, SYMBIOTE_ELEMENTS],
      template:
        '<Action [testOnly_pressed]="pressed()"><ng-template let-state><view [testID]="state.pressed ? \'down\' : \'up\'" /></ng-template></Action>',
    })
    class TemplateHost {
      readonly pressed = pressed;
    }

    registerComposedComponent('scoped-template-host');
    mount(root, TemplateHost);
    await settle();

    const live = createLiveTree(fabric);
    const button = () =>
      live.findLive(live.appRoot(), node => node.props.testID === 'button');
    expect(button()?.children[0]?.props.testID).toBe('up');

    pressed.set(true);
    await settle();
    expect(button()?.children[0]?.props.testID).toBe('down');

    pressed.set(false);
    await settle();
    expect(button()?.children[0]?.props.testID).toBe('up');
  });

  it('supports inline typeof children === function conditional for both ordinary and template callers', async () => {
    const port = portSource(
      'angular-scoped-children-inline',
      { 'index.tsx': INLINE_SOURCE },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'InlineAction')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { InlineAction } = await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    );

    const active = signal(false);

    @Component({
      selector: 'scoped-inline-host',
      imports: [InlineAction, SYMBIOTE_ELEMENTS],
      template:
        '<InlineAction [active]="active()"><ng-template let-state><view [testID]="state.pressed ? \'on\' : \'off\'" /></ng-template></InlineAction>',
    })
    class InlineHost {
      readonly active = active;
    }

    registerComposedComponent('scoped-inline-host');
    mount(root, InlineHost);
    await settle();

    const live = createLiveTree(fabric);
    const button = () =>
      live.findLive(live.appRoot(), node => node.props.testID === 'button');
    expect(button()?.children[0]?.props.testID).toBe('off');

    active.set(true);
    await settle();
    expect(button()?.children[0]?.props.testID).toBe('on');
  });

  it('refuses unsupported render-prop shapes explicitly', () => {
    const cases: [string, string][] = [
      [
        'two-args',
        `
        import type { ReactNode } from 'react';
        import { View } from 'react-native';
        export function Bad({ children }: { children?: ReactNode | ((a: { pressed: boolean }, b: number) => ReactNode) }) {
          const shown = typeof children === 'function' ? children({ pressed: true }, 1) : children;
          return <View>{shown}</View>;
        }`,
      ],
      [
        'wrong-alternate',
        `
        import type { ReactNode } from 'react';
        import { View } from 'react-native';
        export function Bad({ children }: { children?: ReactNode | ((a: { pressed: boolean }) => ReactNode) }) {
          const shown = typeof children === 'function' ? children({ pressed: true }) : null;
          return <View>{shown}</View>;
        }`,
      ],
      [
        'wrong-callee',
        `
        import type { ReactNode } from 'react';
        import { View } from 'react-native';
        const other = (_: { pressed: boolean }) => null;
        export function Bad({ children }: { children?: ReactNode | ((a: { pressed: boolean }) => ReactNode) }) {
          const shown = typeof children === 'function' ? other({ pressed: true }) : children;
          return <View>{shown}</View>;
        }`,
      ],
      [
        'read-outside-jsx',
        `
        import type { ReactNode } from 'react';
        import { View } from 'react-native';
        export function Bad({ children }: { children?: ReactNode | ((a: { pressed: boolean }) => ReactNode) }) {
          const shown = typeof children === 'function' ? children({ pressed: true }) : children;
          if (!shown) throw new Error('missing');
          return <View>{shown}</View>;
        }`,
      ],
      [
        'used-twice',
        `
        import type { ReactNode } from 'react';
        import { View } from 'react-native';
        export function Bad({ children }: { children?: ReactNode | ((a: { pressed: boolean }) => ReactNode) }) {
          const shown = typeof children === 'function' ? children({ pressed: true }) : children;
          return <View>{shown}{shown}</View>;
        }`,
      ],
    ];

    for (const [name, source] of cases) {
      const port = portSource(
        `angular-scoped-bad-${name}`,
        { 'index.tsx': source },
        PORT_TARGET.angular,
      );
      expect(statusOf(port, 'Bad'), name).toBe(
        'children used outside the content of the view',
      );
    }
  });
});
