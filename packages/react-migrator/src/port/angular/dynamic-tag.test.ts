import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, Input, ViewChild, signal } from '@angular/core';
import { expect, it, vi } from 'vitest';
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
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
  import React, { forwardRef } from 'react';
  import { View } from 'react-native';
  type Props = { ScrollViewComponent: typeof View; children: React.ReactNode };
  export const Container = forwardRef<View, Props>(function Container({ ScrollViewComponent, children }, ref) {
    return <View><ScrollViewComponent ref={ref}>{children}</ScrollViewComponent></View>;
  });
`;

const local = `
  import React from 'react';
  import { View } from 'react-native';
  type Props = { A: typeof View; B: typeof View; active: boolean; children: React.ReactNode };
  export function Picker({ A, B, active, children }: Props) {
    const Selected = (active ? A : B) as React.FunctionComponent<{}>;
    return <Selected>{children}</Selected>;
  }
`;

it('refuses mixed local children instead of losing the projected slot', () => {
  const port = portSource(
    'angular-local-mixed',
    {
      'index.tsx': local.replace('{children}', '{children}<View />'),
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Picker')).toBe(
    'JSX children in a native view: no rule yet',
  );
});

const first = vi.fn();
const second = vi.fn();
@Component({
  selector: 'first-scroll',
  imports: [SYMBIOTE_ELEMENTS],
  template: '<view testID="first"><ng-content /></view>',
})
class First {
  @Input() forwardedProps?: object;
  focus = first;
}
@Component({
  selector: 'second-scroll',
  imports: [SYMBIOTE_ELEMENTS],
  template: '<view testID="second"><ng-content /></view>',
})
class Second {
  @Input() forwardedProps?: object;
  focus = second;
}

it('projects children exactly once when a local root changes component', async () => {
  const port = portSource(
    'angular-local-slot',
    { 'index.tsx': local },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Picker')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], dir);
  const { Picker } = await import(/* @vite-ignore */ `${dir}/index.js`);
  const active = signal(true);
  @Component({
    selector: 'local-slot-app',
    imports: [Picker, SYMBIOTE_ELEMENTS],
    template:
      '<Picker [A]="a" [B]="b" [active]="active()"><view testID="child" /></Picker>',
  })
  class App {
    readonly a = First;
    readonly b = Second;
    readonly active = active;
  }
  for (const tag of ['first-scroll', 'second-scroll', 'local-slot-app'])
    registerComposedComponent(tag);
  const live = createLiveTree(installRecordingFabric());
  const root = 90_954;
  mount(root, App);
  try {
    for (const id of ['first', 'second', 'first']) {
      active.set(id === 'first');
      await new Promise(resolve => setTimeout(resolve, 0));
      const views = live.findAllLive(
        live.appRoot(),
        node => !!node.props.testID,
      );
      expect(views.map(view => view.props.testID)).toEqual([id, 'child']);
      expect(
        live.findAllLive(
          views[0].handle,
          node => node.props.testID === 'child',
        ),
      ).toHaveLength(1);
    }
  } finally {
    unmount(root);
  }
});

it('projects into the selected component and forwards calls only while attached', async () => {
  const port = portSource(
    'angular-dynamic-tag',
    { 'index.tsx': source },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Container')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], dir);
  const { Container } = await import(/* @vite-ignore */ `${dir}/index.js`);
  const choice = signal(First);
  let handle: { focus(): void } | undefined;
  @Component({
    selector: 'dynamic-tag-app',
    imports: [Container, SYMBIOTE_ELEMENTS],
    template:
      '<Container [ScrollViewComponent]="choice()"><view testID="child" /></Container>',
  })
  class App {
    readonly choice = choice;
    @ViewChild(Container) set container(value: { focus(): void }) {
      handle = value;
    }
  }
  for (const tag of ['first-scroll', 'second-scroll', 'dynamic-tag-app'])
    registerComposedComponent(tag);
  const live = createLiveTree(installRecordingFabric());
  const root = 90_953;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const projected = (id: string) => {
    const views = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'first' || node.props.testID === 'second',
    );
    expect(views.map(view => view.props.testID)).toEqual([id]);
    const children = views.flatMap(view =>
      live.findAllLive(view.handle, node => node.props.testID === 'child'),
    );
    expect(children).toHaveLength(1);
  };
  mount(root, App);
  try {
    await tick();
    projected('first');
    handle?.focus();
    expect(first).toHaveBeenCalledOnce();
    choice.set(Second);
    await tick();
    projected('second');
    handle?.focus();
    expect(second).toHaveBeenCalledOnce();
  } finally {
    unmount(root);
  }
  handle?.focus();
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
});
