import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, type OnDestroy, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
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

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

const SCROLL_WITH_LOGICAL_SPACER = `
  import React from 'react';
  import { View, type ViewProps } from 'react-native';

  const ScrollWrapper = ({ children, ...rest }: ViewProps) => (
    <View {...rest} testID="scroll-wrapper">
      {children}
    </View>
  );

  export const AwareScroll = ({
    children,
    enabled = true,
    mode = 'coords',
  }: {
    children?: React.ReactNode;
    enabled?: boolean;
    mode?: 'coords' | 'insets' | 'layout';
  }) => (
    <ScrollWrapper>
      {children}
      {enabled && mode === 'layout' && <View testID="layout-spacer" />}
    </ScrollWrapper>
  );
`;

const UNSUPPORTED_OR_GUARD = `
  import React from 'react';
  import { View } from 'react-native';
  export const OrGuard = ({
    children,
    show,
  }: {
    children?: React.ReactNode;
    show?: boolean;
  }) => (
    <View>
      {children}
      {show || <View testID="or-child" />}
    </View>
  );
`;

const UNSUPPORTED_DOUBLE_TERNARY = `
  import React from 'react';
  import { View } from 'react-native';
  export const BothBranches = ({
    children,
    show,
  }: {
    children?: React.ReactNode;
    show?: boolean;
  }) => (
    <View>
      {children}
      {show ? <View testID="a" /> : <View testID="b" />}
    </View>
  );
`;

describe('angular logical && JSX child alongside projected slot', () => {
  it('ports, builds strict AOT, keeps projected child alive, and toggles logical && spacer reactively', async () => {
    const port = portSource(
      'angular-logical-guarded-slot',
      { 'index.tsx': SCROLL_WITH_LOGICAL_SPACER },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'AwareScroll')).toBe('ported');

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { AwareScroll } = (await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    )) as { AwareScroll: Parameters<typeof registerComposedComponent>[1] };

    registerComposedComponent('SlotProbe');
    registerComposedComponent('AwareScrollHost');

    const probe = { creates: 0, destroys: 0 };

    @Component({
      selector: 'SlotProbe',
      standalone: true,
      imports: [SYMBIOTE_ELEMENTS],
      template: `<text testID="slot-probe">inside</text>`,
    })
    class SlotProbe implements OnDestroy {
      constructor() {
        probe.creates += 1;
      }
      ngOnDestroy(): void {
        probe.destroys += 1;
      }
    }

    const enabled = signal(true);
    const mode = signal<'coords' | 'insets' | 'layout'>('coords');

    @Component({
      selector: 'AwareScrollHost',
      standalone: true,
      imports: [AwareScroll as never, SlotProbe],
      template: `
        <AwareScroll [enabled]="enabled()" [mode]="mode()">
          <SlotProbe />
        </AwareScroll>
      `,
    })
    class Host {
      readonly enabled = enabled;
      readonly mode = mode;
    }

    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const root = 91_301;
    const findByTestId = (id: string) =>
      live.findAllLive(live.appRoot(), node => node.props.testID === id)[0];

    mount(root, Host);
    try {
      await tick();
      expect(findByTestId('scroll-wrapper')).toBeDefined();
      expect(findByTestId('slot-probe')).toBeDefined();
      expect(findByTestId('layout-spacer')).toBeUndefined();
      expect(probe.creates).toBe(1);
      expect(probe.destroys).toBe(0);

      mode.set('layout');
      await tick();
      expect(findByTestId('layout-spacer')).toBeDefined();
      expect(findByTestId('slot-probe')).toBeDefined();
      expect(probe.creates).toBe(1);
      expect(probe.destroys).toBe(0);

      enabled.set(false);
      await tick();
      expect(findByTestId('layout-spacer')).toBeUndefined();
      expect(findByTestId('slot-probe')).toBeDefined();
      expect(probe.creates).toBe(1);
      expect(probe.destroys).toBe(0);

      enabled.set(true);
      await tick();
      expect(findByTestId('layout-spacer')).toBeDefined();
      expect(probe.creates).toBe(1);
      expect(probe.destroys).toBe(0);
    } finally {
      unmount(root);
    }
    expect(probe.destroys).toBe(1);
  });

  it('refuses logical || JSX child alongside projected slot', () => {
    const port = portSource(
      'angular-logical-or-slot',
      { 'index.tsx': UNSUPPORTED_OR_GUARD },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'OrGuard')).toBe(
      'JSX children in a native view: no rule yet',
    );
  });

  it('refuses two-branch ternary JSX child alongside projected slot', () => {
    const port = portSource(
      'angular-double-ternary-slot',
      { 'index.tsx': UNSUPPORTED_DOUBLE_TERNARY },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'BothBranches')).toBe(
      'JSX children in a native view: no rule yet',
    );
  });
});
