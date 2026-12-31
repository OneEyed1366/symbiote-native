// A component over a native view, ported to Angular, built as an app builds it and mounted
import '@angular/compiler';
import '../slow-compile.fixture';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Component, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
  SYMBIOTE_ELEMENTS,
} from '@symbiote-native/angular';
import { setNativeViewConfigSource } from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
  payloadOf,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const SPEC = [
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  "import type { ViewProps } from 'react-native';",
  'export interface NativeProps extends ViewProps {',
  '  edges?: Readonly<{ top: string }>;',
  '  mode?: string;',
  '  onPing?: (event: { nativeEvent: { value: string } }) => void;',
  '}',
  "export default codegenNativeComponent<NativeProps>('RNCBox');",
].join('\n');

// A required prop called from a native event handler that React typed through the tag
const PINGER = [
  "import type { ViewProps } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  'export interface PingerProps extends ViewProps {',
  '  onValue: (value: string) => void;',
  '}',
  'export function Pinger({ onValue, ...props }: PingerProps) {',
  '  return <NativeBox {...props} onPing={(event) => { onValue(event.nativeEvent.value); }} />;',
  '}',
].join('\n');

const STORE = [
  "import * as React from 'react';",
  'export const ValueContext = React.createContext<string | null>(null);',
  'export function useValue(): string | null {',
  '  return React.useContext(ValueContext);',
  '}',
].join('\n');

// The shape of `SafeAreaProvider`: children under a Provider, only once a native event set it
const VALUE_PROVIDER = [
  "import * as React from 'react';",
  "import type { ViewProps } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  "import { ValueContext } from './store';",
  'export interface ValueProviderProps extends ViewProps {',
  '  children?: React.ReactNode;',
  '  initial?: string | null;',
  '}',
  'export function ValueProvider({ children, initial, ...props }: ValueProviderProps) {',
  // Read twice in a state's start: TypeScript narrows one value, not two calls of a signal
  '  const [value, setValue] = React.useState<string | null>(initial != null ? initial.trim() : null);',
  '  return (',
  '    <NativeBox {...props} onPing={(event) => { setValue(event.nativeEvent.value); }}>',
  '      {value != null ? (',
  '        <ValueContext.Provider value={value}>{children}</ValueContext.Provider>',
  '      ) : null}',
  '    </NativeBox>',
  '  );',
  '}',
  'export function Either({ children, initial, ...props }: ValueProviderProps) {',
  '  return <NativeBox {...props}>{initial ? children : <NativeBox />}</NativeBox>;',
  '}',
].join('\n');

// An app that forgets `[onValue]`, built beside the port it imports
const APP_WITHOUT_REQUIRED = [
  "import { Component } from '@angular/core';",
  "import { Pinger } from '../out';",
  "@Component({ selector: 'missing-app', standalone: true, imports: [Pinger], template: '<Pinger />' })",
  'export class MissingApp {}',
].join('\n');

const TYPES = [
  "import type * as React from 'react';",
  "import type { ViewProps } from 'react-native';",
  'export interface NativeBoxProps extends ViewProps {',
  '  children?: React.ReactNode;',
  '  mode?: string;',
  '}',
].join('\n');

const BOX = [
  "import * as React from 'react';",
  "import type { View } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  "import type { NativeBoxProps } from './types';",
  'export type BoxProps = NativeBoxProps & { edge?: string };',
  'export const Box = React.forwardRef<View, BoxProps>(({ edge, ...props }, ref) => {',
  // Read twice: TypeScript narrows one value, not two calls of a signal
  "  const edges = React.useMemo(() => ({ top: edge === undefined ? 'off' : edge.trim() }), [edge]);",
  '  return <NativeBox {...props} edges={edges} ref={ref} />;',
  '});',
  'export const Stale = React.forwardRef<View, NativeBoxProps>(({ mode, ...props }, ref) => {',
  "  const label = mode ?? 'padding';",
  '  return <NativeBox {...props} mode={label} ref={ref} />;',
  '});',
  'export type NarrowProps = Record<string, string>;',
  'export const Narrow = React.forwardRef<View, NarrowProps>(({ ...props }, ref) => {',
  '  return <NativeBox {...props} ref={ref} />;',
  '});',
].join('\n');

const ported = portSource(
  'angular-view',
  {
    'index.ts': ['Box', 'Pinger', 'store', 'ValueProvider']
      .map(name => `export * from './${name}';`)
      .join('\n'),
    'Box.tsx': BOX,
    'Pinger.tsx': PINGER,
    'store.ts': STORE,
    'ValueProvider.tsx': VALUE_PROVIDER,
    'types.ts': TYPES,
    'specs/NativeBox.ts': SPEC,
  },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Box') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
// A codegen spec needs the TurboModule registry, which a headless run does not have
vi.doMock(`${aotDir}/specs/NativeBox.js`, () => ({ default: 'RNCBox' }));
const empty = {
  Box: class {},
  Stale: class {},
  Pinger: class {},
  ValueProvider: class {},
  injectValue: () => () => null,
};
const { Box, Stale, Pinger, ValueProvider, injectValue } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : empty;

const ROOT_TAG = 90_621;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const edge = signal('additive');
const pinged: string[] = [];

setNativeViewConfigSource(() => ({
  directEventTypes: { topPing: { registrationName: 'onPing' } },
}));

@Component({
  selector: 'box-app',
  standalone: true,
  imports: [Box, SYMBIOTE_ELEMENTS],
  template: `<Box [edge]="edge()" mode="margin" testID="box"
    ><text>inside</text></Box
  >`,
})
class BoxApp {
  readonly edge = edge;
}

@Component({
  selector: 'ping-app',
  standalone: true,
  imports: [Pinger],
  template: `<Pinger [onValue]="record" />`,
})
class PingApp {
  readonly record = (value: string): void => void pinged.push(value);
}
let createdReaders = 0;

@Component({
  selector: 'value-reader',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `<text>{{ value() }}</text>`,
})
class ValueReader {
  readonly value: () => string | null = injectValue();
  readonly order = ++createdReaders;
}

@Component({
  selector: 'value-app',
  standalone: true,
  imports: [ValueProvider, ValueReader],
  template: `<ValueProvider
    ><ng-template><value-reader /></ng-template
  ></ValueProvider>`,
})
class ValueApp {}

@Component({
  selector: 'seeded-app',
  standalone: true,
  imports: [ValueProvider, ValueReader],
  template: `<ValueProvider initial=" seeded "
    ><ng-template><value-reader /></ng-template
  ></ValueProvider>`,
})
class SeededApp {}

const label = signal('first');

@Component({
  selector: 'stale-app',
  standalone: true,
  imports: [Stale],
  template: `<Stale [mode]="label()" />`,
})
class StaleApp {
  readonly label = label;
}

for (const selector of [
  'box-app',
  'stale-app',
  'ping-app',
  'value-app',
  'seeded-app',
  'value-reader',
]) {
  registerComposedComponent(selector);
}

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

async function remount(app: Parameters<typeof mount>[1]): Promise<void> {
  unmount(ROOT_TAG);
  fabric.reset();
  mount(ROOT_TAG, app);
  await tick();
}

async function ping(value: string): Promise<void> {
  const target = fabric.find(
    each => each.viewName === 'RNCBox',
  )?.instanceHandle;
  if (typeof target !== 'object' || target === null)
    throw new Error('no RNCBox was created');
  fabric.fireEvent(target, 'topPing', { value });
  await tick();
  await tick();
}

function boxPayload(): Record<string, unknown> {
  const view = fabric.find(each => each.viewName === 'RNCBox');
  if (!view) throw new Error('no RNCBox was created');
  return payloadOf(view.handle);
}

beforeEach(async () => {
  fabric.reset();
  edge.set('additive');
  mount(ROOT_TAG, BoxApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

describe('the Angular port of a component over a native view', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Box')).toBe('ported');
  });

  // A member the walk cannot see would get no input, so a static attribute would vanish
  it('refuses a props type it cannot list the members of', () => {
    expect(statusOf(ported, 'Narrow')).toContain('Record');
  });

  // `setup` runs once where React ran the body on every render
  it('follows a prop the body derives a value from', async () => {
    await remount(StaleApp);
    expect(boxPayload().mode).toBe('first');

    label.set('second');
    await tick();
    await tick();

    expect(statusOf(ported, 'Stale')).toBe('ported');
    expect(boxPayload().mode).toBe('second');
  });

  it('paints its children inside the native view', () => {
    expect(live.serialize(live.appRoot())).toBe(
      '#surface(RNCBox(RCTText(RCTRawText "inside")))',
    );
  });

  // `mode` is declared by an imported base type: without an input a static one is dropped silently
  it('commits the computed prop and what the rest spread carried, not the prop it consumed', () => {
    expect(boxPayload()).toMatchObject({
      edges: { top: 'additive' },
      mode: 'margin',
      testID: 'box',
    });
    expect(boxPayload()).not.toHaveProperty('edge');
  });

  it('hands a native event to the required callback prop', async () => {
    await remount(PingApp);

    await ping('pong');

    expect(pinged).toEqual(['pong']);
  });

  // A dynamically created component skips the template check, so the read itself has to fail
  it('fails a read of a required input nobody set, naming it', async () => {
    const { PortedElement } = await import(
      /* @vite-ignore */ `${aotDir}/ported-element.js`
    );

    expect(() => PortedElement.required(undefined, 'onValue')).toThrow(
      '`onValue`',
    );
    expect(PortedElement.required(null, 'onValue')).toBeNull();
  });

  // As in React, where leaving a required prop out is a type error
  it('fails the build of an app template that leaves a required input out', () => {
    const root = dirname(ported.outDir);
    const appDir = join(root, 'app');
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, 'app.ts'), APP_WITHOUT_REQUIRED);

    expect(() =>
      buildAngularPort(appDir, ['app.ts'], `${root}/app-aot`, root),
    ).toThrow("Required input 'onValue'");
  });

  it('recomputes the native prop when the input changes', async () => {
    edge.set('maximum');
    await tick();
    await tick();

    expect(boxPayload()).toMatchObject({
      edges: { top: 'maximum' },
      testID: 'box',
    });
  });
});

describe('the Angular port of a native view that provides a context to its children', () => {
  beforeEach(async () => {
    createdReaders = 0;
    await remount(ValueApp);
  });

  // As upstream, where `{value != null ? ... : null}` creates no child to read a missing value
  it('creates no child while the condition does not hold', () => {
    expect(statusOf(ported, 'ValueProvider')).toBe('ported');
    expect(createdReaders).toBe(0);
    expect(live.serialize(live.appRoot())).toBe('#surface(RNCBox)');
  });

  it('creates the child once the condition holds, and the child reads the provided value', async () => {
    await ping('first');

    expect(live.serialize(live.appRoot())).toBe(
      '#surface(RNCBox(RCTText(RCTRawText "first")))',
    );
    expect(createdReaders).toBe(1);
  });

  it('hands a later value to the child it already created', async () => {
    await ping('first');
    await ping('second');

    expect(live.serialize(live.appRoot())).toBe(
      '#surface(RNCBox(RCTText(RCTRawText "second")))',
    );
    expect(createdReaders).toBe(1);
  });

  it('starts the state from what the input held on creation', async () => {
    await remount(SeededApp);
    await tick();

    expect(live.serialize(live.appRoot())).toBe(
      '#surface(RNCBox(RCTText(RCTRawText "seeded")))',
    );
  });

  it('refuses children it has no rule for', () => {
    expect(statusOf(ported, 'Either')).toContain('JSX children');
  });
});
