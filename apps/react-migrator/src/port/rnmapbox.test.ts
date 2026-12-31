import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

describe('rnmapbox wave2a react root causes', () => {
  it('replaces @ts-expect-error on lowered native view JSX elements so it does not become unused', () => {
    const files = {
      'index.ts': `export { Layer, ImageLayer } from './Layer';`,
      'LayerNativeComponent.ts': `
import type { HostComponent, ViewProps } from 'react-native';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
export interface NativeProps extends ViewProps {
  id?: string;
}
export default codegenNativeComponent<NativeProps>('RNMBXLayer') as HostComponent<NativeProps>;
`,
      'Layer.tsx': `
import * as React from 'react';
import LayerNativeComponent from './LayerNativeComponent';

export class Layer extends React.Component<{ id?: string }> {
  setNativeLayer = (_node: unknown) => {};
  render() {
    return (
      // @ts-expect-error just codegen stuff
      <LayerNativeComponent ref={this.setNativeLayer} id={this.props.id} />
    );
  }
}

export const ImageLayer = (props: { id?: string }) => {
  const imageRef = React.useRef<unknown>(null);
  // @ts-expect-error just codegen stuff
  return <LayerNativeComponent ref={imageRef} id={props.id} />;
};
`,
    };

    const ported = portSource('rnmapbox-ts-expect-error', files, PORT_TARGET.react);
    const out = readFileSync(join(ported.outDir, 'Layer.tsx'), 'utf8');
    expect(out).not.toContain('@ts-expect-error');
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('does not shadow star-reexported classes with export type from .public-types.d.ts', () => {
    const files = {
      'index.ts': `
export { AnimatedPoint } from './classes';
import { AnimatedPoint } from './classes';
export const make = () => {
  const pt = new AnimatedPoint({ type: 'Point', coordinates: [0, 0] });
  pt.timing({ coordinates: [1, 2], easing: x => x, duration: 500 });
  return pt;
};
`,
      'classes/AnimatedPoint.js': `
export class AnimatedPoint {
  constructor(point = { type: 'Point', coordinates: [0, 0] }) {
    this.value = point;
  }
  timing(config = { coordinates: [0, 0] }) {
    return config;
  }
  stopAnimation() {}
}
`,
      'classes/index.js': `
export * from './AnimatedPoint';
`,
      'classes/index.d.ts': `
export class AnimatedPoint {
  constructor(point: { type: 'Point'; coordinates: number[] });
  timing({
    coordinates,
    easing,
    duration,
  }: {
    coordinates: number[];
    easing?: (x: number) => number;
    duration?: number;
  });
  stopAnimation();
}
`,
    };

    const ported = portSource('rnmapbox-star-class-export', files, PORT_TARGET.react);
    const classesIndex = readFileSync(
      join(ported.outDir, 'classes/index.ts'),
      'utf8',
    );
    expect(classesIndex).not.toMatch(/export type\s*\{[^}]*\bAnimatedPoint\b/);
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('accepts listeners cast to (...args: readonly Object[]) => unknown on NativeEventEmitter.addListener', () => {
    const files = {
      'index.ts': `
import { NativeEventEmitter } from 'react-native';

const emitter = new NativeEventEmitter();
const handler = (_event: { ok: boolean }) => {};

export const sub = emitter.addListener(
  'update',
  handler as (...args: readonly Object[]) => unknown,
);
`,
    };

    const ported = portSource('rnmapbox-emitter-listener', files, PORT_TARGET.react);
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('lowers local const aliases of imported native specs (plain and cast) to createElement', () => {
    const files = {
      'index.ts': `export { Camera, Viewport } from './Camera';`,
      'CameraNativeComponent.ts': `
import type { HostComponent, ViewProps } from 'react-native';
import type { DirectEventHandler } from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
type TrackingEvent = { type: string; payloadRenamed: { follow: boolean } };
export interface NativeProps extends ViewProps {
  zoomLevel?: number;
  onTrackingChange?: DirectEventHandler<TrackingEvent>;
}
export default codegenNativeComponent<NativeProps>('RNMBXCamera') as HostComponent<NativeProps>;
export type NativeCameraReal = HostComponent<
  Omit<NativeProps, 'onTrackingChange'> & {
    onTrackingChange?: DirectEventHandler<{ type: 'tracking'; payload: { follow: boolean } }>;
  }
>;
`,
      'Camera.tsx': `
import * as React from 'react';
import type { NativeMethods, NativeSyntheticEvent } from 'react-native';
import NativeCameraView, { type NativeCameraReal, type NativeProps } from './CameraNativeComponent';

type CameraRefType = React.Component<NativeProps> & Readonly<NativeMethods>;

export const Camera = () => {
  const ref = React.useRef<CameraRefType>(null);
  return (
    <RNMBXCamera
      ref={ref}
      zoomLevel={5}
      // @ts-ignore codegen mismatch
      onTrackingChange={(_e: NativeSyntheticEvent<{ type: string; payload: { follow: boolean } }>) => {}}
    />
  );
};

export const Viewport = () => {
  const ref = React.useRef<CameraRefType>(null);
  return (
    <RNMBXViewport
      ref={ref}
      zoomLevel={5}
      // @ts-ignore codegen mismatch
      onTrackingChange={(_e: NativeSyntheticEvent<{ type: string; payload: { follow: boolean } }>) => {}}
    />
  );
};

const RNMBXCamera = NativeCameraView;
const RNMBXViewport = NativeCameraView as NativeCameraReal;
`,
    };

    const ported = portSource('rnmapbox-native-alias-ref', files, PORT_TARGET.react);
    const out = readFileSync(join(ported.outDir, 'Camera.tsx'), 'utf8');
    expect(out.match(/createElement\("RNMBXCamera"/g)?.length).toBe(2);
    expect(out).not.toContain('const RNMBXCamera =');
    expect(out).not.toContain('const RNMBXViewport =');
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });
});
