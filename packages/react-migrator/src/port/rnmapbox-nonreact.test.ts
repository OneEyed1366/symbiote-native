import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { h, nextTick } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { missingExports } from '../oracle/surface';
import { portPackage } from './port-package';
import { portSource } from './rules-harness';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './targets';

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('wave2a static assets and rnmapbox non-react root causes', () => {
  it('normalizes a possibly nested Solid children array', () => {
    const ported = portSource(
      'rnmapbox-solid-child-array',
      {
        'index.ts': `import React, { type ReactNode } from 'react';
export function cloneChildren(children: ReactNode) {
  if (!children) return null;
  let foundChildren: (typeof children)[] | null = null;
  if (!Array.isArray(children)) foundChildren = [children];
  else foundChildren = children;
  return React.Children.map(foundChildren.filter(child => !!child), child => child);
}`,
      },
      'solid',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'solid')).toEqual([]);
  });

  it('checks a child type inside a kept class children callback', () => {
    const ported = portSource(
      'rnmapbox-solid-kept-child-type',
      {
        'index.tsx': `import React from 'react';
import { View } from 'react-native';
export class Layer {
  constructor(private children: React.ReactNode) {}
  hasView() {
    let found = false;
    React.Children.forEach(this.children, child => { if (child?.type === View) found = true; });
    return found;
  }
}`,
      },
      'solid',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'solid')).toEqual([]);
  });

  it('renders filtered children after reading them as data', () => {
    const ported = portSource(
      'rnmapbox-solid-filtered-children',
      {
        'index.tsx': `import React from 'react';
import { View } from 'react-native';
function Callout() { return null; }
export function Annotation(props: { children?: React.ReactNode }) {
  const children = React.Children.toArray(props.children);
  const callout = children.find(c => React.isValidElement(c) && c.type === Callout);
  const content = children.filter(c => c !== callout);
  return <View><View>{content}</View>{callout}</View>;
}`,
      },
      'solid',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'solid')).toEqual([]);
  });

  it('checks a typed child from a Solid children list', () => {
    const ported = portSource(
      'rnmapbox-solid-child-guard',
      {
        'index.tsx': `import React, { type ReactNode } from 'react';
import { View } from 'react-native';
function Image() { return null; }
const isImage = (child: ReactNode): child is React.ReactElement<typeof Image> =>
  React.isValidElement(child) && child.type === Image;
export function Images(props: { children?: ReactNode }) {
  const invalid = React.Children.toArray(props.children).find(child => !isImage(child));
  return <View testID={String(Boolean(invalid))}>{props.children}</View>;
}`,
      },
      'solid',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'solid')).toEqual([]);
  });

  it('forwards class props to a host view without making extra attributes explicit', () => {
    const ported = portSource(
      'rnmapbox-solid-spread',
      {
        'index.tsx': `import React from 'react';
import { View, Text, type ViewProps } from 'react-native';
type Props = ViewProps & { title?: string; extra?: string };
export class Callout extends React.PureComponent<Props> {
  get hasChildren() { return React.Children.count(this.props.children) > 0; }
  custom() { return <View {...this.props}>{this.props.children}</View>; }
  normal() { return <Text>{this.props.title}{this.props.extra}</Text>; }
  render() { const content = this.hasChildren ? this.custom() : this.normal(); return <View>{content}</View>; }
}`,
      },
      'solid',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'solid')).toEqual([]);
  });

  it('preserves Solid component statics for consumers', () => {
    const ported = portSource(
      'rnmapbox-solid-static',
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
      'solid',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'solid')).toEqual([]);
  });

  it('preserves contextual typing for Solid derived values', () => {
    const ported = portSource(
      'rnmapbox-solid-derived',
      {
        'index.tsx': `import React, { useState } from 'react';
import { View } from 'react-native';
type Data = { layers?: string[] };
type Props = { json: Data | URL };
export function Style(props: Props) {
  const [fetched] = useState({});
  const json: Data = typeof props.json === 'object' ? props.json : fetched;
  return <View testID={String(json.layers?.length)} />;
}`,
      },
      'solid',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'solid')).toEqual([]);
  });
  it('preserves an exported class static even when the component does not read it', () => {
    const ported = portSource(
      'rnmapbox-unused-static',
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
      'angular',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'angular')).toEqual([]);
  });

  it('does not retain an unused recursive type after children are lowered', () => {
    const ported = portSource(
      'rnmapbox-children-alias',
      {
        'index.tsx': `import React, { type ReactElement } from 'react';
import { View } from 'react-native';
type TypedReactNode<T> = ReactElement<T> | Array<TypedReactNode<T>> | never;
type Props = { children?: TypedReactNode<typeof View> };
export function Images(props: Props) { return <View>{props.children}</View>; }`,
      },
      'angular',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'angular')).toEqual([]);
  });
  it('keeps initializer contextual typing when deriving a typed value', () => {
    const ported = portSource(
      'rnmapbox-weak-derived',
      {
        'index.tsx': `import React, { useState } from 'react';
import { View } from 'react-native';
type Data = { layers?: string[] };
type Props = { json: Data | URL };
export function Style(props: Props) {
  const [fetched] = useState({});
  const json: Data = typeof props.json === 'object' ? props.json : fetched;
  return <View testID={String(json.layers?.length)} />;
}`,
      },
      'angular',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'angular')).toEqual([]);
  });

  it('uses sibling declarations for a JavaScript barrel class', () => {
    const ported = portSource(
      'rnmapbox-barrel-declaration',
      {
        'index.ts': `export * from './classes'; export * from './use';`,
        'classes/index.js': `export * from './Point';`,
        'classes/index.d.ts': `export class Point { timing(options: { coordinates: number[]; easing?: (x: number) => number }): void; }`,
        'classes/Point.js': `export class Point { timing({ coordinates }) { return coordinates; } }`,
        'use.ts': `import { Point } from './classes';
export function animate(p: Point) { p.timing({coordinates: [1], easing: x => x}); }`,
      },
      'angular',
    );
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'angular')).toEqual([]);
  });

  it('accepts host instances in a native command ref alias', () => {
    const files = {
      'index.ts': `export * from './commands'; export * from './use';`,
      'commands.ts': `
import { findNodeHandle } from 'react-native';
export type NativeRef = React.Component;
export class Commands {
  nativeRef?: NativeRef;
  setNativeRef(ref: NativeRef) { this.nativeRef = ref; }
  handle(ref: NativeRef) { return findNodeHandle(ref); }
}`,
      'use.ts': `
import type { IHostInstance } from '@symbiote-native/engine';
import { Commands } from './commands';
export function attach(ref: IHostInstance) { new Commands().setNativeRef(ref); }`,
    };
    const ported = portSource('rnmapbox-command-ref-alias', files, 'angular');
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'angular')).toEqual([]);
  });

  it('lets a locally exported enum shadow a star re-export', () => {
    const files = {
      'index.ts': `export * from './remote'; export enum StyleURL { Local = 'local' }`,
      'remote.ts': `export enum StyleURL { Remote = 'remote' } export const other = 1;`,
    };
    for (const target of [
      'angular',
      'vue-sfc',
      'vue-tsx',
      'solid',
      'svelte',
    ] as const) {
      const ported = portSource(
        `rnmapbox-shadow-enum-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('preserves generic parameters on exposed class methods', () => {
    const files = {
      'index.ts': `export { Marker } from './Marker';`,
      'Marker.tsx': `
import React from 'react';
import { View } from 'react-native';
export class Marker extends React.Component<{ testID?: string }> {
  convert<T extends string, Result = T>(value: T): Result { return value as unknown as Result; }
  render() { return <View />; }
}`,
    };
    for (const target of ['angular'] as const) {
      const ported = portSource(
        `rnmapbox-generic-handle-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });
  it('draws a component passed as a prop from a kept class', () => {
    const source = `
import React from 'react';
type Props = { _nativeImpl: React.ComponentType<{ label: string }>; label: string };
export class MapView extends React.Component<Props> {
  state = { ready: true };
  render() {
    const props = this.props;
    return <props._nativeImpl {...props} />;
  }
}`;
    for (const target of [
      PORT_TARGET.vueSfc,
      PORT_TARGET.vueTsx,
      PORT_TARGET.solid,
      PORT_TARGET.svelte,
      PORT_TARGET.angular,
    ]) {
      const ported = portSource(
        `rnmapbox-kept-member-${target}`,
        { 'index.tsx': source },
        target,
      );
      expect(
        ported.entries.find(entry => entry.name === 'MapView')?.status,
        target,
      ).toBe('ported');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('ports a context provider inside a kept class', () => {
    const source = `
import React from 'react';
import { Text } from 'react-native';
const Context = React.createContext('fallback');
function Child() { const value = React.useContext(Context); return <Text>{value}</Text>; }
export class MapView extends React.Component {
  state = { ready: true };
  render() { return <Context.Provider value="provided"><Child /></Context.Provider>; }
}`;
    for (const target of ['vue-sfc', 'vue-tsx', 'solid', 'svelte'] as const) {
      const ported = portSource(
        `rnmapbox-kept-provider-${target}`,
        { 'index.tsx': source },
        target,
      );
      expect(
        ported.entries.filter(entry => entry.status === 'refused'),
        target,
      ).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
    const angular = portSource(
      'rnmapbox-kept-provider-angular',
      { 'index.tsx': source },
      PORT_TARGET.angular,
    );
    expect(
      angular.entries.find(entry => entry.name === 'MapView')?.reason,
    ).toBe('a kept class names no props type to list inputs from');
  }, 30_000);

  it('provides a kept class context to a mounted descendant', async () => {
    const source = `
import React from 'react';
const Context = React.createContext('fallback');
export const observed: string[] = [];
function Child() { const value = React.useContext(Context); observed.push(value); return null; }
export class MapView extends React.Component {
  state = { ready: true };
  render() { return <Context.Provider value="provided"><Child /></Context.Provider>; }
}`;
    const ported = portSource(
      'rnmapbox-kept-context-runtime',
      { 'index.tsx': source },
      PORT_TARGET.vueTsx,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    const mod: { MapView: Component; observed: string[] } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.tsx`
    );
    installRecordingFabric();
    const root = 90_582;
    try {
      mount(root, h(mod.MapView));
      await nextTick();
      expect(mod.observed).toContain('provided');
    } finally {
      unmount(root);
    }
  });

  it('copies static binary image assets verbatim from srcDir to outDir', () => {
    const root = mkdtempSync(join(tmpdir(), 'symbiote-assets-'));
    tempDirs.push(root);
    const srcDir = join(root, 'src');
    const outDir = join(root, 'out');
    mkdirSync(join(srcDir, 'assets'), { recursive: true });
    writeFileSync(join(srcDir, 'index.ts'), 'export const value = 1;\n');
    writeFileSync(
      join(srcDir, 'assets', 'png.d.ts'),
      'declare module "*.png";\n',
    );
    writeFileSync(join(srcDir, 'assets', 'heading.png'), PNG_BYTES);

    const report = portPackage(srcDir, outDir, PORT_TARGET.react);
    const copied = join(outDir, 'assets', 'heading.png');
    expect(existsSync(copied)).toBe(true);
    expect(readFileSync(copied)).toEqual(PNG_BYTES);
    expect(report.files).toContain(join('assets', 'heading.png'));
  });

  it('keeps React Component type references in non-react ports', () => {
    const files = {
      'index.ts': `export { type NativeRefType, nativeRef } from './nativeRef';`,
      'nativeRef.ts': `
import { type RefObject, type Component, type MutableRefObject } from 'react';
import { type NativeMethods, type HostComponent } from 'react-native';

export type NativeRefType<P> = MutableRefObject<
  (Component<P> & Readonly<NativeMethods>) | null
>;

export function nativeRef<P extends {}>(
  c: RefObject<HostComponent<P> | null>,
): MutableRefObject<(Component<P> & Readonly<NativeMethods>) | null> {
  return c as NativeRefType<P>;
}
`,
    };

    const ported = portSource(
      'rnmapbox-component-type',
      files,
      PORT_TARGET.vueTsx,
    );
    const refused = ported.entries.filter(entry => entry.status === 'refused');
    expect(refused).toEqual([]);
  });

  it('keeps React SyntheticEvent type references in non-react ports', () => {
    const files = {
      'index.ts': `
import { type SyntheticEvent } from 'react';

export type MapboxGLEvent<
  T extends string,
  P = { id: string },
  V = Element,
> = SyntheticEvent<V, { type: T; payload: P }>;
`,
    };

    const ported = portSource(
      'rnmapbox-synthetic-event',
      files,
      PORT_TARGET.vueTsx,
    );
    const refused = ported.entries.filter(entry => entry.status === 'refused');
    expect(refused).toEqual([]);
  });

  it('ports destructured useContext results in non-react targets', () => {
    const files = {
      'index.ts': `export { Consumer } from './Consumer';`,
      'MapContext.ts': `
import { createContext } from 'react';

export const MapContext = createContext<{ label: string }>({ label: 'init' });
`,
      'Consumer.tsx': `
import { useContext } from 'react';
import { Text } from 'react-native';
import { MapContext } from './MapContext';

export function Consumer() {
  const { label } = useContext(MapContext);
  return <Text>{label}</Text>;
}
`,
    };

    const ported = portSource(
      'rnmapbox-usecontext-destructured',
      files,
      PORT_TARGET.vueTsx,
    );
    const refused = ported.entries.filter(entry => entry.status === 'refused');
    expect(refused).toEqual([]);
    const out = readFileSync(join(ported.outDir, 'Consumer.tsx'), 'utf8');
    expect(out).toContain('label');
  });
});

const NON_REACT_TARGETS = [
  PORT_TARGET.vueTsx,
  PORT_TARGET.vueSfc,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
] as const;

function refusalsOf(ported: ReturnType<typeof portSource>) {
  return ported.entries
    .filter(entry => entry.status === 'refused')
    .map(entry => `${entry.name}: ${entry.reason}`);
}

function readOut(
  ported: ReturnType<typeof portSource>,
  baseName: string,
): string {
  for (const ext of ['.tsx', '.ts', '.vue', '.svelte']) {
    const file = join(ported.outDir, `${baseName}${ext}`);
    if (existsSync(file)) return readFileSync(file, 'utf8');
  }
  return '';
}

describe('wave2a rnmapbox non-react refusal clusters', () => {
  it('ports ComponentProps of a non-host class component in layer Props types', () => {
    const files = {
      'index.ts': `export { default as AbstractLayer } from './Layer';\nexport { default as FillLayer } from './FillLayer';`,
      'Layer.tsx': `
import React from 'react';
type PropsBase = { id: string; sourceID?: string };
class AbstractLayer<PropsType extends PropsBase = PropsBase> extends React.PureComponent<PropsType> {}
export default AbstractLayer;
`,
      'FillLayer.tsx': `
import React from 'react';
import { View } from 'react-native';
import AbstractLayer from './Layer';
type Props = { color?: string } & React.ComponentProps<typeof AbstractLayer>;
export default class FillLayer extends AbstractLayer<Props> {
  render() { return <View />; }
}
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-layer-props-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      expect(readOut(ported, 'Layer')).not.toContain('React.ComponentProps');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('ports ComponentProps of an imported component inside a kept class', () => {
    const files = {
      'index.ts': `export { default } from './UserLocation';`,
      'LocationPuck.tsx': `
import { memo } from 'react';
import { View } from 'react-native';
export type Props = { androidRenderMode?: 'normal' | 'compass'; puckBearing?: string };
export const LocationPuck = memo((props: Props) => <View />);
export default LocationPuck;
`,
      'UserLocation.tsx': `
import React from 'react';
import LocationPuck from './LocationPuck';
export default class UserLocation extends React.PureComponent<{ androidRenderMode?: 'normal' | 'compass'; puckBearing?: string }> {
  renderPuck() {
    const { androidRenderMode, puckBearing } = this.props;
    const props: React.ComponentProps<typeof LocationPuck> = {
      androidRenderMode,
      puckBearing,
    };
    return <LocationPuck {...props} />;
  }
  render() { return this.renderPuck(); }
}
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-puck-props-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(readOut(ported, 'UserLocation')).not.toContain(
        'React.ComponentProps',
      );
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('lowers cloneReactChildrenWithProps with a React.Fragment guard', () => {
    const files = {
      'index.ts': `
import React, { type ReactNode } from 'react';
export function cloneReactChildrenWithProps(
  children: ReactNode,
  propsToAdd: { [key: string]: string } = {},
) {
  if (!children) return null;
  const foundChildren = Array.isArray(children) ? children : [children];
  const filteredChildren = foundChildren.filter((child) => !!child);
  return React.Children.map(filteredChildren, (child) => {
    if (!React.isValidElement(child)) {
      return child;
    }
    if (child.type === React.Fragment) {
      return child;
    }
    return React.cloneElement(child, propsToAdd);
  });
}
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-clone-children-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      const out = readOut(ported, 'index');
      expect(out).toContain('cloneElement');
      expect(out).not.toContain('React.Fragment');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('ports a typeof React.PureComponent<P> component type in a helper', () => {
    const files = {
      'index.tsx': `
import React from 'react';
import { Layer } from './Layer';
type GenericProps = { key?: string; id: string };
const LayerComponent = Layer as unknown as typeof React.PureComponent<GenericProps>;
export function asLayerComponent(id: string) {
  const props: GenericProps = { id };
  return <LayerComponent key={id} id={props.id} />;
}
`,
      'Layer.tsx': `
import React from 'react';
export class Layer extends React.PureComponent<{ id: string }> {
  render() { return null; }
}
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-pure-type-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(readOut(ported, 'index')).not.toContain('React.PureComponent');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('ports destructured useContext results with member defaults', () => {
    const files = {
      'index.ts': `export { StyleImport } from './StyleImport';`,
      'MapContext.ts': `
import { createContext } from 'react';
export const MapContext = createContext<{ map: string | null; styleGeneration?: number }>({ map: null });
export default MapContext;
`,
      'StyleImport.tsx': `
import { useContext, useEffect } from 'react';
import MapContext from './MapContext';
export function StyleImport(props: { id: string }) {
  const { map, styleGeneration = 0 } = useContext(MapContext);
  useEffect(() => {
    if (!map || styleGeneration === 0) return;
    void props.id;
  }, [map, styleGeneration, props.id]);
  return null;
}
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-ctx-default-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });
});

describe('wave2a rnmapbox surface and props-whole root causes', () => {
  it('re-exports all names of an exported object-destructuring binding through export *', () => {
    const files = {
      'index.ts': `export * from './NativeModule';`,
      'NativeModule.ts': `
const NativeModule = {
  OfflinePackDownloadState: { Active: 'active' },
  LineJoin: { Bevel: 'bevel' },
  StyleSource: { DefaultSourceID: 'mapbox' },
  TileServers: { Mapbox: 'mapbox' },
  removeCustomHeader(_name: string): void {},
  setAccessToken(_token: string | null): Promise<string | null> { return Promise.resolve(null); },
  setWellKnownTileServer(_server: string): void {},
  clearData(): Promise<void> { return Promise.resolve(); },
  getAccessToken(): Promise<string> { return Promise.resolve(''); },
  setTelemetryEnabled(_enabled: boolean): void {},
  setConnected(_connected: boolean): void {},
  setLanguage(_language: string | null): Promise<void> { return Promise.resolve(); },
};
export function setWorkerUrl(_url: string): void {}
export const {
  OfflinePackDownloadState, LineJoin, StyleSource, TileServers,
  removeCustomHeader, setAccessToken, setWellKnownTileServer, clearData,
  getAccessToken, setTelemetryEnabled, setConnected, setLanguage,
} = NativeModule;
`,
    };
    const names = [
      'OfflinePackDownloadState',
      'LineJoin',
      'StyleSource',
      'TileServers',
      'removeCustomHeader',
      'setAccessToken',
      'setWellKnownTileServer',
      'clearData',
      'getAccessToken',
      'setTelemetryEnabled',
      'setConnected',
      'setLanguage',
    ];
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-star-destructured-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      const upstream = resolve(dirname(ported.outDir), 'in', 'index.ts');
      const copyEntry = join(ported.outDir, ported.entryOut);
      expect(missingExports(upstream, copyEntry, target)).toEqual([]);
      const barrel = readOut(ported, 'index');
      for (const name of names) {
        expect(barrel, `${target} ${name}`).toContain(name);
      }
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('ports memo components that read props whole with object spread and deps arrays', () => {
    const files = {
      'index.ts': `export { SpreadMemo } from './SpreadMemo';\nexport { TerrainLike } from './TerrainLike';`,
      'SpreadMemo.tsx': `
import { memo, useMemo } from 'react';
import { View } from 'react-native';
type Props = { accessibilityLabel?: string; testID?: string };
export const SpreadMemo = memo((props: Props) => {
  const baseProps = useMemo(() => {
    return { ...props, testID: props.testID ?? 'none' };
  }, [props]);
  return <View {...baseProps} />;
});
`,
      'TerrainLike.tsx': `
import { memo, useMemo } from 'react';
import { View } from 'react-native';
type Props = { accessibilityLabel?: string; style?: { backgroundColor?: string } };
export const TerrainLike = memo((props: Props) => {
  let { style = {} } = props;
  if (props.accessibilityLabel) {
    style = { ...style, backgroundColor: 'red' };
  }
  const baseProps = useMemo(() => ({ ...props, style }), [props, style]);
  return <View {...baseProps} />;
});
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-props-spread-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('ports forwardRef components passing props whole and destructuring in an inner block', () => {
    const files = {
      'index.ts': `export { WholeForward } from './WholeForward';\nexport { NestedDestructure } from './NestedDestructure';`,
      'WholeForward.tsx': `
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
type Props = { allowUpdates?: boolean; testID?: string };
function readWhole(p: Props) { return p.testID ?? ''; }
export const WholeForward = forwardRef<{ ping: () => string }, Props>((props, ref) => {
  const { allowUpdates = true } = props;
  const latestProps = useRef(props);
  latestProps.current = props;
  useImperativeHandle(ref, () => ({
    ping() {
      if (!allowUpdates) return '';
      readWhole(latestProps.current);
      return readWhole(props);
    },
  }));
  return <View testID={props.testID} />;
});
`,
      'NestedDestructure.tsx': `
import { forwardRef, useEffect, useImperativeHandle } from 'react';
import { View } from 'react-native';
type Props = { minZoom?: number; testID?: string };
export const NestedDestructure = forwardRef<{ read: () => string }, Props>((props, ref) => {
  useImperativeHandle(ref, () => ({ read: () => props.testID ?? '' }));
  useEffect(() => {
    const { minZoom, maxZoom } = props as Props & { maxZoom?: number };
    if (minZoom !== undefined && maxZoom !== undefined) return;
  }, [props.minZoom]);
  return <View testID={props.testID} />;
});
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-props-forward-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('ports an anonymous default-exported memo component', () => {
    const files = {
      'index.ts': `export { default as StyleImport } from './StyleImport';\nexport type { Props } from './StyleImport';`,
      'StyleImport.tsx': `
import { memo } from 'react';
import { View } from 'react-native';
export type Props = { testID?: string; config?: { color?: string } };
export default memo((props: Props) => {
  return <View testID={props.testID} />;
});
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-default-memo-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });
});

describe('wave2a rnmapbox remaining refusal root causes', () => {
  const SPEC_FILE = `
import type { HostComponent, ViewProps } from 'react-native';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
export interface BoxProps extends ViewProps {}
export default codegenNativeComponent<BoxProps>('TestBox') as HostComponent<BoxProps>;
`;

  it('binds local refs from a useRef wrapper and an aliased native view', () => {
    const files = {
      'index.ts': `export { Lightish } from './Lightish';\nexport { Viewportish } from './Viewportish';`,
      'specs/BoxNativeComponent.ts': SPEC_FILE,
      'nativeRef.ts': `export default function nativeRef<T>(box: T): T { return box; }`,
      'Lightish.tsx': `
import { forwardRef, useRef } from 'react';
import NativeBox from './specs/BoxNativeComponent';
import nativeRef from './nativeRef';
export const Lightish = forwardRef<unknown, { testID?: string }>((props, _ref) => {
  const boxRef = nativeRef(useRef(null));
  return (
    // @ts-expect-error suppressed upstream codegen mismatch
    <NativeBox ref={boxRef} testID={props.testID} />
  );
});
`,
      'Viewportish.tsx': `
import { useRef } from 'react';
import NativeBox, { type BoxProps } from './specs/BoxNativeComponent';
const AliasedBox = NativeBox;
export const Viewportish = (props: BoxProps) => {
  const boxRef = useRef(null);
  return <AliasedBox {...props} ref={boxRef} />;
};
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-local-ref-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('accepts useCallback on a named function in useImperativeHandle members', () => {
    const files = {
      'index.ts': `export { HandleComp } from './HandleComp';`,
      'HandleComp.tsx': `
import { forwardRef, useCallback, useImperativeHandle } from 'react';
import { View } from 'react-native';
export const HandleComp = forwardRef<{ run: (v: number) => number }, { base?: number }>((props, ref) => {
  const inner = (v: number) => v + (props.base ?? 0);
  const run = useCallback(inner, [props.base]);
  useImperativeHandle(ref, () => ({ run }));
  return <View />;
});
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-handle-cb-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('normalizes React.Fragment with a static key attribute', () => {
    const files = {
      'index.ts': `export { KeyedFrag } from './KeyedFrag';`,
      'KeyedFrag.tsx': `
import React from 'react';
import { View, Text } from 'react-native';
export const KeyedFrag = () => (
  <React.Fragment key="wrapper-key">
    <View />
    <Text>hi</Text>
  </React.Fragment>
);
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-keyed-frag-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('lowers class static value fields and getters on PureComponent', () => {
    const files = {
      'index.ts': `export { Imagesish } from './Imagesish';\nexport { Calloutish } from './Calloutish';`,
      'Imagesish.tsx': `
import React from 'react';
import { View } from 'react-native';
export class Imagesish extends React.PureComponent<{ name?: string }> {
  static NATIVE_ASSETS_KEY = 'assets';
  render() {
    return <View testID={Imagesish.NATIVE_ASSETS_KEY + (this.props.name ?? '')} />;
  }
}
`,
      'Calloutish.tsx': `
import React from 'react';
import { View } from 'react-native';
export class Calloutish extends React.PureComponent<{ hint?: string }> {
  get _label() { return this.props.hint ?? 'none'; }
  get _count() { return this.props.hint ? 1 : 0; }
  render() { return <View accessibilityLabel={this._label} testID={String(this._count)} />; }
}
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-class-extra-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });
});

describe('wave2a web and Camera root causes', () => {
  it('treats a cast useRef box as a local ref across targets', () => {
    const files = {
      'index.ts': `export { Cam } from './Cam';`,
      'Cam.tsx': `
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
type BoxType = { focus: () => void };
export const Cam = forwardRef<{ run: () => void }, { testID?: string }>((props, ref) => {
  const nativeBox = useRef<{ focus: () => void }>(null) as BoxType & { current?: unknown };
  useImperativeHandle(ref, () => ({ run: () => nativeBox.current?.focus() }));
  return <View ref={nativeBox} testID={props.testID} />;
});
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-cast-ref-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('accepts spread arrays among useEffect dependencies', () => {
    const files = {
      'index.ts': `export { Eff } from './Eff';`,
      'Eff.tsx': `
import { useEffect } from 'react';
import { View } from 'react-native';
export const Eff = ({ id, extra, onTick }: { id: string; extra: string[]; onTick: (s: string) => void }) => {
  useEffect(() => {
    onTick(id);
  }, [id, ...extra]);
  return <View />;
};
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-eff-spread-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('ports member-derived object pattern locals without a body-derived refusal', () => {
    const files = {
      'index.ts': `export { default as AnchorBox } from './AnchorBox';`,
      'AnchorBox.tsx': `
import { forwardRef, memo, useImperativeHandle } from 'react';
import { View } from 'react-native';
const DEFAULT_ANCHOR = { x: 0.5, y: 0.5 };
type Props = { anchor?: { x: number; y: number }; label: string };
function AnchorBox(props: Props, ref: unknown) {
  const { x, y } = props.anchor ?? DEFAULT_ANCHOR;
  useImperativeHandle(ref, () => ({ getPos: () => ({ x, y }) }), [x, y]);
  return <View testID={props.label + ':' + x + ':' + y} />;
}
export default memo(forwardRef(AnchorBox));
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-anchor-${target}`, files, target);
      expect(refusalsOf(ported)).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('drops static literal key attributes outside lists on svelte', () => {
    const files = {
      'index.ts': `export { Two } from './Two';`,
      'Two.tsx': `
import { View } from 'react-native';
const Leaf = ({ id }: { id: string }) => <View testID={id} />;
export const Two = () => (
  <View>
    <Leaf id="a" key="first-leaf" />
    <Leaf id="b" key="second-leaf" />
  </View>
);
`,
    };
    const ported = portSource('rnmapbox-svelte-static-key', files, 'svelte');
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'svelte')).toEqual([]);
  });

  it('lowers this.<method>.bind(this) in class components across targets', () => {
    const files = {
      'index.ts': `export { default as ImagesBind } from './ImagesBind';`,
      'ImagesBind.tsx': `
import React from 'react';
import { View } from 'react-native';
class ImagesBind extends React.PureComponent<{ onMissing?: (key: string) => void }> {
  _onMissing(event: { nativeEvent?: { key?: string } }) {
    this.props.onMissing?.(event.nativeEvent?.key ?? '');
  }
  render() {
    const props = {
      onTouchEnd: () => this._onMissing({}),
      onLayout: this._onMissing.bind(this),
    };
    return <View {...props} />;
  }
}
export default ImagesBind;
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-class-bind-${target}`, files, target);
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('lowers a component factory passing props.children to a child element in vue targets', () => {
    const files = {
      'index.ts': `export { VectorSource } from './tileSources';`,
      'tileSources.tsx': `
import type { ReactNode } from 'react';
import { View } from 'react-native';

type SourceProps = {
  id: string;
  spec: { type: string };
  children?: ReactNode;
};

const Source = (_props: SourceProps) => <View />;

function createTileSource(type: 'vector' | 'raster', displayName: string) {
  const TileSource = (props: { id: string; children?: ReactNode }) => {
    const spec = { type };
    return (
      <Source id={props.id} spec={spec}>
        {props.children}
      </Source>
    );
  };
  TileSource.displayName = displayName;
  return TileSource;
}

export const VectorSource = createTileSource('vector', 'VectorSource');
`,
    };
    for (const target of ['vue-sfc', 'vue-tsx'] as const) {
      const ported = portSource(
        `rnmapbox-tile-source-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      if (target === 'vue-sfc') {
        expect(typecheckPort(ported.outDir, target), target).toEqual([]);
      }
    }
  });

  it('lowers a headless memo component factory in vue and solid targets', () => {
    const files = {
      'index.ts': `export { Light } from './styleObjects';`,
      'styleObjects.tsx': `
import { memo, useEffect } from 'react';

type StyleProps = { color?: string };

function createStyleObject(kind: 'light' | 'rain', displayName: string) {
  const Component = memo((props: StyleProps) => {
    useEffect(() => {
      void kind;
      void props.color;
    }, [props.color]);
    return null;
  });
  Component.displayName = displayName;
  return Component;
}

export const Light = createStyleObject('light', 'Light');
`,
    };
    for (const target of ['vue-sfc', 'vue-tsx', 'solid'] as const) {
      const ported = portSource(
        `rnmapbox-style-object-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('lowers a headless forwardRef component factory with state and imperative handle in vue targets', () => {
    const files = {
      'index.ts': `export { createLayer } from './AbstractLayer';`,
      'AbstractLayer.tsx': `
import { forwardRef, useImperativeHandle, useState } from 'react';

type LayerProps = { id: string };
type LayerRef = { setNativeProps: (next: Partial<LayerProps>) => void };

export function createLayer(type: 'fill' | 'line', displayName: string) {
  const Layer = forwardRef<LayerRef, LayerProps>((props, ref) => {
    const [nativeProps, setNativeProps] = useState<Partial<LayerProps>>({});
    useImperativeHandle(ref, () => ({
      setNativeProps: (next) =>
        setNativeProps((previous) => ({ ...previous, ...next })),
    }));
    void type;
    void props.id;
    void nativeProps;
    return null;
  });
  Layer.displayName = displayName;
  return Layer;
}
`,
    };
    for (const target of ['vue-sfc', 'vue-tsx'] as const) {
      const ported = portSource(
        `rnmapbox-create-layer-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
    const solidPort = portSource('rnmapbox-create-layer-solid', files, 'solid');
    expect(refusalsOf(solidPort)).toEqual([]);
    expect(typecheckPort(solidPort.outDir, 'solid')).toEqual([]);
  });

  it('lowers an arrow-function forwardRef component factory with a local ref and imperative handle', () => {
    const files = {
      'index.ts': `export { default as createFabricMap } from './createFabricMap';`,
      'createFabricMap.tsx': `
import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import type { View } from 'react-native';

export interface FabricMapHandle {
  ping: () => void;
}
type MapViewProps = { testID?: string };
type Commands = { ping: (ref: unknown) => void };

const createFabricMap = (
  ViewComponent: React.ComponentType<MapViewProps & { ref?: unknown }>,
  Commands: Commands,
) => {
  return forwardRef<FabricMapHandle | null, MapViewProps>((props, ref) => {
    const fabricRef = useRef<React.ElementRef<typeof View>>(null);
    useImperativeHandle(ref, () => ({
      ping() {
        if (fabricRef.current) Commands.ping(fabricRef.current);
      },
    }));
    return <ViewComponent {...props} ref={fabricRef} />;
  });
};

export default createFabricMap;
`,
    };
    for (const target of ['vue-sfc', 'vue-tsx'] as const) {
      const ported = portSource(
        `maps-create-fabric-map-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
    for (const target of ['solid', 'svelte'] as const) {
      const ported = portSource(
        `maps-create-fabric-map-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
    const angularPort = portSource(
      'maps-create-fabric-map-angular',
      files,
      'angular',
    );
    expect(refusalsOf(angularPort), 'angular').toEqual([]);
  });

  it('exposes a const instance returned directly by useImperativeHandle', () => {
    const files = {
      'index.ts': `export { Marker } from './Marker';`,
      'Marker.tsx': `
import { forwardRef, useImperativeHandle, useMemo } from 'react';
import { View } from 'react-native';

class MarkerInstance {
  getId(): string { return 'm1'; }
}

export const Marker = forwardRef<MarkerInstance, { testID?: string }>((props, ref) => {
  const marker = useMemo(() => new MarkerInstance(), []);
  useImperativeHandle(ref, () => marker, [marker]);
  return <View testID={props.testID} />;
});
`,
    };
    for (const target of ['vue-sfc', 'vue-tsx', 'solid', 'svelte'] as const) {
      const ported = portSource(
        `rnmapbox-marker-handle-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
      if (target === 'svelte') {
        const output = readFileSync(
          join(ported.outDir, 'Marker.svelte'),
          'utf8',
        );
        expect(output).toMatch(/const handle(?:: [^=]+)? = marker;/);
        expect(output).toContain('export const current = handle;');
      }
    }
  });

  it('keeps a capitalized third-party import used as a constructor, not a JSX tag', () => {
    const files = {
      'index.ts': `export { MarkerView } from './MarkerView';`,
      'node_modules/fake-map-lib/index.d.ts': `
export declare class Marker {
  constructor(options: { label: string });
  getLabel(): string;
}
`,
      'MarkerView.tsx': `
import { useMemo } from 'react';
import { Text } from 'react-native';
import { Marker } from 'fake-map-lib';

export function MarkerView(props: { label: string }) {
  const marker = useMemo(() => new Marker({ label: props.label }), [props.label]);
  return <Text>{marker.getLabel()}</Text>;
}
`,
    };
    const ported = portSource('rnmapbox-marker-ctor-vue-sfc', files, 'vue-sfc');
    expect(refusalsOf(ported), 'vue-sfc').toEqual([]);
    const out = readFileSync(join(ported.outDir, 'MarkerView.vue'), 'utf8');
    expect(out).toContain("import { Marker } from 'fake-map-lib';");
    expect(out).toContain('new Marker(');
  });

  it('keeps a sibling module import used by an inlined mixin', () => {
    const files = {
      'index.ts': `export { default } from './components/Pointish';`,
      'utils.ts': `export function format(value: string) { return value; }`,
      'components/Bridge.tsx': `
import { format } from '../utils';
export default function Bridge(Base: new (...args: any[]) => object) {
  return class extends Base { label() { return format('hello'); } };
}`,
      'components/Pointish.tsx': `
import React from 'react';
import { Text } from 'react-native';
import Bridge from './Bridge';
class Pointish extends Bridge(React.PureComponent) {
  render() { return <Text>{this.label()}</Text>; }
}
export default Pointish;
`,
    };
    const ported = portSource('rnmapbox-mixin-import', files, 'vue-tsx');
    expect(refusalsOf(ported)).toEqual([]);
    expect(typecheckPort(ported.outDir, 'vue-tsx')).toEqual([]);
  });

  it('ports an exported class extending a mixin over a component base', async () => {
    const files = {
      'index.ts': `export { Shape } from './Shape';`,
      'Base.tsx': `
import React from 'react';
export default class Base<P> extends React.PureComponent<P> {
  prefix() { return 'base'; }
}`,
      'Bridge.tsx': `
export default function Bridge(Base: new (...args: any[]) => object, suffix: string) {
  return class extends Base {
    tag: string;
    constructor(...args: any[]) { super(...args); this.tag = suffix; }
    label() { return this.tag; }
  };
}`,
      'Shape.tsx': `
import { Text } from 'react-native';
import Base from './Base';
import Bridge from './Bridge';
type Props = { label: string };
export class Shape extends Bridge(Base<Props>, '!') {
  display() { return this.prefix() + this.props.label + super.label(); }
  render() { return <Text>{this.display()}</Text>; }
}`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-mixin-base-${target}`, files, target);
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
    const vue = portSource(
      'rnmapbox-mixin-base-runtime',
      files,
      PORT_TARGET.vueTsx,
    );
    const built: {
      ShapeElement: new (props: { label: string }) => { display(): string };
    } = await import(/* @vite-ignore */ `${vue.outDir}/Shape.ts`);
    expect(new built.ShapeElement({ label: 'value' }).display()).toBe(
      'basevalue!',
    );
  });
  it('ports a mixin class with state and a pressed child', () => {
    const files = {
      'index.ts': `export { default } from './MapView';`,
      'Bridge.tsx': `export default function Bridge(Base: new (...args: any[]) => object) {
  return class extends Base { tag = 'map'; };
}`,
      'MapView.tsx': `
import React from 'react';
import { View } from 'react-native';
import Bridge from './Bridge';
class MapView extends Bridge(React.PureComponent<{}>) {
  state: { ready: boolean };
  constructor(props: {}) { super(props); this.state = { ready: false }; }
  render() { return <View onPress={() => this.setState({ ready: true })} />; }
}
export default MapView;
`,
    };
    for (const target of ['vue-sfc', 'vue-tsx', 'solid', 'svelte'] as const) {
      const ported = portSource(
        `rnmapbox-mixin-press-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('ports a mixin class with declared state initialized in its constructor', () => {
    const files = {
      'index.ts': `export { default } from './MapView';`,
      'Bridge.tsx': `
export default function Bridge(Base: new (...args: any[]) => object, tag: string) {
  return class extends Base { tag = tag; };
}`,
      'MapView.tsx': `
import React from 'react';
import { Text } from 'react-native';
import Bridge from './Bridge';
type Props = { label: string };
class MapView extends Bridge(React.PureComponent<Props>, 'map') {
  state: { ready: boolean };
  constructor(props: Props) { super(props); this.state = { ready: false }; }
  render() { return <Text>{this.state.ready ? this.props.label : this.tag}</Text>; }
}
export default MapView;
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `rnmapbox-mixin-state-${target}`,
        files,
        target,
      );
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });
  it('inlines a stateless mixin class wrapping React.PureComponent', () => {
    const files = {
      'index.ts': `export { default as Pointish } from './Pointish';`,
      'BridgeMixin.tsx': `
import React from 'react';
const BridgeMixin = <
  Props extends object,
  BaseComponent extends new (...args: any[]) => React.Component<Props>,
>(
  Base: BaseComponent,
  tag: string,
) =>
  class extends Base {
    _tag: string;
    _queue: string[];
    constructor(...args: any[]) {
      super(...args);
      this._tag = tag;
      this._queue = [];
    }
    _format(label: string) {
      return this._tag + ':' + this._queue.length + ':' + label;
    }
  };
export default BridgeMixin;
`,
      'Pointish.tsx': `
import React from 'react';
import { Text } from 'react-native';
import BridgeMixin from './BridgeMixin';
type Props = { label: string };
class Pointish extends BridgeMixin(React.PureComponent<Props>, 'pt') {
  _display() {
    return super._format(this.props.label);
  }
  render() {
    return <Text>{this._display()}</Text>;
  }
}
export default Pointish;
`,
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`rnmapbox-mixin-${target}`, files, target);
      expect(refusalsOf(ported), target).toEqual([]);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });
});
