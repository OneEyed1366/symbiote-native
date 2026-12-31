import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, Input, signal } from '@angular/core';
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

const DONE_TEXT_SOURCE = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  'export const Done = ({',
  '  children,',
  '  text,',
  '}: {',
  '  children?: React.ReactNode;',
  '  text?: string | number;',
  '}) => <Text>{children ?? text ?? "Done"}</Text>;',
].join('\n');

const LABEL_ONLY_SOURCE = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  'export const Label = ({',
  '  text,',
  '}: {',
  '  text?: string | number;',
  '}) => <Text>{text ?? "Fallback"}</Text>;',
].join('\n');

const ICON_FALLBACK_SOURCE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'const DefaultIcon = ({ type, disabled }: { type: string; disabled?: boolean }) => (',
  '  <View testID={`icon-${type}-${disabled ? "off" : "on"}`} />',
  ');',
  'export const Next = ({',
  '  children,',
  '  disabled,',
  '  icon: IconContainer = DefaultIcon,',
  '}: {',
  '  children?: React.ReactNode;',
  '  disabled?: boolean;',
  '  icon?: React.ComponentType<{ type: string; disabled?: boolean }>;',
  '}) => (',
  '  <View testID="root">',
  '    {children ?? <IconContainer disabled={disabled} type="next" />}',
  '  </View>',
  ');',
].join('\n');

const DONE_STATIC_FALLBACK = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  'export const DoneStatic = ({',
  '  children,',
  '}: {',
  '  children?: React.ReactNode;',
  '}) => <Text>{children ?? null ?? "Done"}</Text>;',
].join('\n');

describe('angular toolbar children nullish fallback', () => {
  it('ports, builds AOT, projects children, and updates chained text fallback dynamically', async () => {
    const port = portSource(
      'angular-toolbar-done-text',
      { 'index.tsx': DONE_TEXT_SOURCE },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Done')).toBe('ported');
    const dir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], dir);
    const { Done } = await import(/* @vite-ignore */ `${dir}/index.js`);

    const label = signal<string | number | undefined>(undefined);
    @Component({
      selector: 'done-toolbar-app',
      imports: [Done, SYMBIOTE_ELEMENTS],
      template: [
        '<view testID="wrap">',
        '  <Done></Done>',
        '  <Done [text]="label()"></Done>',
        '  <Done text="hidden">Close</Done>',
        '</view>',
      ].join(''),
    })
    class App {
      readonly label = label;
    }
    registerComposedComponent('done-toolbar-app');

    const live = createLiveTree(installRecordingFabric());
    const root = 91_001;
    const textValues = () => live.texts(live.appRoot());

    mount(root, App);
    try {
      await tick();
      expect(textValues()).toContain('Done');
      expect(textValues()).toContain('Close');
      expect(textValues()).not.toContain('hidden');

      label.set('Save');
      await tick();
      expect(textValues()).toContain('Save');
      expect(textValues()).toContain('Close');
      expect(textValues()).not.toContain('hidden');

      label.set(0);
      await tick();
      expect(textValues()).toContain('0');

      label.set(undefined);
      await tick();
      expect(textValues().filter(v => v === 'Done')).toHaveLength(2);
    } finally {
      unmount(root);
    }
  });

  it('ports, builds AOT, and updates non-slot nullish value expressions', async () => {
    const port = portSource(
      'angular-toolbar-label-nullish',
      { 'index.tsx': LABEL_ONLY_SOURCE },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Label')).toBe('ported');
    const dir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], dir);
    const { Label } = await import(/* @vite-ignore */ `${dir}/index.js`);

    const label = signal<string | number | undefined>(undefined);
    @Component({
      selector: 'label-nullish-app',
      imports: [Label, SYMBIOTE_ELEMENTS],
      template: '<Label [text]="label()"></Label>',
    })
    class App {
      readonly label = label;
    }
    registerComposedComponent('label-nullish-app');

    const live = createLiveTree(installRecordingFabric());
    const root = 91_002;
    const textValues = () => live.texts(live.appRoot());

    mount(root, App);
    try {
      await tick();
      expect(textValues()).toEqual(['Fallback']);

      label.set('Apply');
      await tick();
      expect(textValues()).toEqual(['Apply']);

      label.set('  Apply ');
      await tick();
      expect(textValues()).toEqual(['  Apply ']);

      label.set(0);
      await tick();
      expect(textValues()).toEqual(['0']);

      label.set(undefined);
      await tick();
      expect(textValues()).toEqual(['Fallback']);
    } finally {
      unmount(root);
    }
  });

  it('ports, builds AOT, renders dynamic fallback icon when unprojected, and hides it when projected', async () => {
    const port = portSource(
      'angular-toolbar-next-icon',
      { 'index.tsx': ICON_FALLBACK_SOURCE },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Next')).toBe('ported');
    const dir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], dir);
    const { Next } = await import(/* @vite-ignore */ `${dir}/index.js`);

    @Component({
      selector: 'alt-icon',
      imports: [SYMBIOTE_ELEMENTS],
      template:
        "<view [testID]=\"'alt-' + forwardedProps?.type + '-' + (forwardedProps?.disabled ? 'off' : 'on')\" />",
    })
    class AltIcon {
      @Input() forwardedProps?: { type?: string; disabled?: boolean };
    }

    const disabled = signal(false);
    const icon = signal<unknown>(undefined);
    @Component({
      selector: 'next-toolbar-app',
      imports: [Next, SYMBIOTE_ELEMENTS],
      template: [
        '<view testID="wrap">',
        '  <Next [disabled]="disabled()" [icon]="icon()"></Next>',
        '  <Next [disabled]="true"><view testID="given" /></Next>',
        '</view>',
      ].join(''),
    })
    class App {
      readonly disabled = disabled;
      readonly icon = icon;
    }
    registerComposedComponent('alt-icon');
    registerComposedComponent('next-toolbar-app');

    const live = createLiveTree(installRecordingFabric());
    const root = 91_003;
    const ids = () =>
      live
        .findAllLive(
          live.appRoot(),
          node =>
            typeof node.props.testID === 'string' &&
            node.props.testID !== 'wrap' &&
            node.props.testID !== 'root',
        )
        .map(node => node.props.testID);

    mount(root, App);
    try {
      await tick();
      expect(ids()).toContain('icon-next-on');
      expect(ids()).toContain('given');
      expect(ids()).not.toContain('icon-next-off');

      disabled.set(true);
      await tick();
      expect(ids()).toContain('icon-next-off');
      expect(ids()).toContain('given');

      icon.set(AltIcon);
      await tick();
      expect(ids()).toContain('alt-next-off');
      expect(ids()).toContain('given');
      expect(ids()).not.toContain('icon-next-off');
    } finally {
      unmount(root);
    }
  });

  it('collapses intermediate nullish literals in children ?? null ?? "Done"', async () => {
    const port = portSource(
      'angular-toolbar-static-fallback',
      { 'index.tsx': DONE_STATIC_FALLBACK },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'DoneStatic')).toBe('ported');
    const dir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], dir);
    const { DoneStatic } = await import(/* @vite-ignore */ `${dir}/index.js`);

    @Component({
      selector: 'done-static-app',
      imports: [DoneStatic, SYMBIOTE_ELEMENTS],
      template:
        '<view><DoneStatic></DoneStatic><DoneStatic>Custom</DoneStatic></view>',
    })
    class App {}
    registerComposedComponent('done-static-app');

    const live = createLiveTree(installRecordingFabric());
    const root = 91_004;
    const textValues = () => live.texts(live.appRoot());

    mount(root, App);
    try {
      await tick();
      expect(textValues()).toEqual(['Done', 'Custom']);
    } finally {
      unmount(root);
    }
  });

  it('refuses a nullish fallback that references children again', () => {
    const source = [
      "import * as React from 'react';",
      "import { View } from 'react-native';",
      'export const Dup = ({ children }: { children?: React.ReactNode }) => (',
      '  <View>{children ?? <View>{children}</View>}</View>',
      ');',
    ].join('\n');
    const port = portSource(
      'angular-toolbar-dup-children',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Dup')).not.toBe('ported');
  });
});
