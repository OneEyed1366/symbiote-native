import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

const REAL_OVER_KEYBOARD = fileURLToPath(
  new URL(
    '../../../node_modules/react-native-keyboard-controller/src/views/OverKeyboardView/index.tsx',
    import.meta.url,
  ),
);

const OVER_KEYBOARD_SOURCE = readFileSync(REAL_OVER_KEYBOARD, 'utf8');

const OVER_KEYBOARD_FILES: Record<string, string> = {
  'index.ts':
    "export { default as OverKeyboardView } from './views/OverKeyboardView';",
  'views/OverKeyboardView/index.tsx': OVER_KEYBOARD_SOURCE,
  'bindings.tsx': `
    import React from 'react';
    import { View, type ViewProps } from 'react-native';
    export function RCTOverKeyboardView({ visible, children }: ViewProps & { visible?: boolean }) {
      return <View testID={visible ? 'okv-native-visible' : 'okv-native-hidden'}>{children}</View>;
    }
  `,
  'hooks.ts': `
    export function useWindowDimensions() {
      return { width: 390, height: 844 };
    }
  `,
  'types.ts': `
    export type OverKeyboardViewProps = { visible?: boolean };
  `,
};

const NESTED_PROVIDER = `
  import React, { createContext } from 'react';
  import { View } from 'react-native';
  const Ctx = createContext('init');
  export function NestedProvider({ value, children }: { value: string; children?: React.ReactNode }) {
    return (
      <View>
        <View>
          <Ctx.Provider value={value}>{children}</Ctx.Provider>
        </View>
      </View>
    );
  }
`;

const TWO_CONDITIONAL_SLOTS = `
  import React from 'react';
  import { View } from 'react-native';
  export function TwoSlots({ a, b, children }: { a: boolean; b: boolean; children?: React.ReactNode }) {
    return (
      <View>
        <View>{a && children}</View>
        <View>{b && children}</View>
      </View>
    );
  }
`;

const MIXED_SLOT_AND_CONDITIONAL = `
  import React from 'react';
  import { View } from 'react-native';
  export function MixedSlots({ show, children }: { show: boolean; children?: React.ReactNode }) {
    return (
      <View>
        <View>{children}</View>
        <View>{show && children}</View>
      </View>
    );
  }
`;

const tick = () => new Promise<void>(done => setTimeout(done, 0));

describe('Angular nested conditional children in native view', () => {
  it('ports upstream OverKeyboardView under strict AOT with live projection, updates, and detach', async () => {
    const port = portSource(
      'angular-over-keyboard-view',
      OVER_KEYBOARD_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'OverKeyboardView')).toBe('ported');

    const ledger = JSON.parse(
      readFileSync(join(port.outDir, 'ledger.json'), 'utf8'),
    ) as { entries: Array<{ name: string; notes: string[] }> };
    const entry = ledger.entries.find(e => e.name === 'OverKeyboardView');
    expect(entry?.notes).toContain(
      'the app wraps the children in `<ng-template>`',
    );

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { OverKeyboardView } = await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    );

    let probeCreates = 0;
    let probeDestroys = 0;
    @Component({
      selector: 'okv-probe',
      standalone: true,
      imports: [SYMBIOTE_ELEMENTS],
      template: '<view testID="probe"></view>',
    })
    class Probe implements OnDestroy {
      constructor() {
        probeCreates += 1;
      }
      ngOnDestroy(): void {
        probeDestroys += 1;
      }
    }

    const visible = signal(false);
    const label = signal('first');
    @Component({
      selector: 'okv-app',
      standalone: true,
      imports: [OverKeyboardView, Probe, SYMBIOTE_ELEMENTS],
      template: `
        <OverKeyboardView [visible]="visible()">
          <ng-template>
            <okv-probe />
            <text testID="label">{{ label() }}</text>
          </ng-template>
        </OverKeyboardView>
      `,
    })
    class App {
      readonly visible = visible;
      readonly label = label;
    }

    registerComposedComponent('okv-probe');
    registerComposedComponent('okv-app');
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const root = 91_201;
    mount(root, App);

    const findByTestId = (id: string) =>
      live.findAllLive(live.appRoot(), node => node.props.testID === id)[0];

    try {
      await tick();
      expect(probeCreates).toBe(0);
      expect(findByTestId('probe')).toBeUndefined();

      visible.set(true);
      await tick();
      expect(probeCreates).toBe(1);
      expect(probeDestroys).toBe(0);
      expect(findByTestId('probe')).toBeDefined();
      expect(live.serialize(live.appRoot())).toContain('first');

      label.set('second');
      await tick();
      expect(probeCreates).toBe(1);
      expect(probeDestroys).toBe(0);
      expect(live.serialize(live.appRoot())).toContain('second');

      visible.set(false);
      await tick();
      expect(probeDestroys).toBe(1);
      expect(findByTestId('probe')).toBeUndefined();

      visible.set(true);
      await tick();
      expect(probeCreates).toBe(2);
      expect(probeDestroys).toBe(1);
      expect(findByTestId('probe')).toBeDefined();
    } finally {
      unmount(root);
    }
    expect(probeDestroys).toBe(2);
  });

  it('refuses a Context.Provider inside a nested native view', () => {
    const port = portSource(
      'angular-nested-provider',
      { 'index.tsx': NESTED_PROVIDER },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'NestedProvider')).toBe(
      'JSX children in a native view: no rule yet',
    );
  });

  it('refuses multiple conditional slots in nested views', () => {
    const port = portSource(
      'angular-two-conditional-slots',
      { 'index.tsx': TWO_CONDITIONAL_SLOTS },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'TwoSlots')).toBe(
      'multiple conditional or provided templates: no rule yet',
    );
  });

  it('refuses mixed projected and conditional children in one component', () => {
    const port = portSource(
      'angular-mixed-slot-and-conditional',
      { 'index.tsx': MIXED_SLOT_AND_CONDITIONAL },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'MixedSlots')).toBe(
      'mixed projected and conditional children: no rule yet',
    );
  });
});
