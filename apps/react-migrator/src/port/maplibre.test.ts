import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';
import { printModule, stripStatementTypes } from './codegen.ts';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ALL_TARGETS = Object.values(PORT_TARGET);

describe('maplibre wave2a root causes', () => {
  it('narrows ViewProps press keys on codegen NativeProps that declare their own onPress', () => {
    const files = {
      'index.ts': `export { default } from './MarkerViewNativeComponent';`,
      'MarkerViewNativeComponent.ts': `
import {
  codegenNativeComponent,
  type CodegenTypes,
  type HostComponent,
  type ViewProps,
} from 'react-native';

type NativeMarkerPressEvent = { id: string };

export interface NativeProps extends ViewProps {
  id: string;
  onPress?: CodegenTypes.BubblingEventHandler<NativeMarkerPressEvent>;
}

export default codegenNativeComponent<NativeProps>(
  'MLRNMarkerView',
) as HostComponent<NativeProps>;
`,
    };

    for (const target of ALL_TARGETS) {
      const ported = portSource('maplibre-native-onpress', files, target);
      const emitted = readFileSync(
        join(ported.outDir, 'MarkerViewNativeComponent.ts'),
        'utf8',
      );
      expect(emitted, target).toMatch(
        /extends Omit<ViewProps,\s*['"]onPress['"]>/,
      );
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('keeps both press keys narrowed when a codegen NativeProps overrides onPress and onLongPress', () => {
    const files = {
      'index.ts': `export { default } from './MapViewNativeComponent';`,
      'MapViewNativeComponent.ts': `
import {
  codegenNativeComponent,
  type CodegenTypes,
  type HostComponent,
  type ViewProps,
} from 'react-native';

type NativePressEvent = { lngLat: number[] };

export interface NativeProps extends ViewProps {
  onPress?: CodegenTypes.BubblingEventHandler<NativePressEvent>;
  onLongPress?: CodegenTypes.BubblingEventHandler<NativePressEvent>;
}

export default codegenNativeComponent<NativeProps>(
  'MLRNMapView',
) as HostComponent<NativeProps>;
`,
    };

    const ported = portSource(
      'maplibre-native-press-pair',
      files,
      PORT_TARGET.react,
    );
    const emitted = readFileSync(
      join(ported.outDir, 'MapViewNativeComponent.ts'),
      'utf8',
    );
    expect(emitted).toMatch(
      /extends Omit<ViewProps,\s*["']onPress["']\s*\|\s*["']onLongPress["']>/,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('exposes Animated.AnimatedWithChildren on every target', () => {
    const files = {
      'index.ts': `export { AnimatedPoint } from './AnimatedPoint';`,
      'AnimatedPoint.ts': `
import { Animated } from 'react-native';

const AnimatedWithChildren = Object.getPrototypeOf(
  Animated.ValueXY,
) as typeof Animated.AnimatedWithChildren;

export class AnimatedPoint extends AnimatedWithChildren {
  override __attach(): void {}
  override __detach(): void {}
}
`,
    };

    for (const target of ALL_TARGETS) {
      const ported = portSource(
        'maplibre-animated-with-children',
        files,
        target,
      );
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  });

  it('does not add override to methods extending untyped Object.getPrototypeOf', () => {
    const files = {
      'index.ts': `export { AnimatedSub } from './AnimatedSub';`,
      'AnimatedSub.ts': `
import { Animated } from 'react-native';

const Base = Object.getPrototypeOf(Animated.ValueXY);

export class AnimatedSub extends Base {
  __detach(): void {
    super.__detach();
  }
}
`,
    };

    const ported = portSource(
      'maplibre-untyped-super',
      files,
      PORT_TARGET.react,
    );
    const emitted = readFileSync(join(ported.outDir, 'AnimatedSub.ts'), 'utf8');
    expect(emitted).not.toContain('override __detach');
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('keeps StyleValue processColor symbol guard compiling against engine processColor', () => {
    const files = {
      'index.ts': `export { transformColor } from './StyleValue';`,
      'StyleValue.ts': `
import { processColor } from 'react-native';

export type RawValueType = string | number | boolean;

export function transformColor(raw: string): RawValueType {
  let rawStyle: RawValueType | undefined = raw;
  const color = processColor(rawStyle);
  if (color === null || color === undefined || typeof color === 'symbol') {
    rawStyle = 'ff0000';
  } else {
    rawStyle = color;
  }
  return rawStyle;
}
`,
    };

    const ported = portSource(
      'maplibre-style-value-color',
      files,
      PORT_TARGET.react,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('allows AnimatedWithChildren subclass to override addListener with a custom payload', () => {
    const files = {
      'index.ts': `export { AnimatedPoint } from './AnimatedPoint';`,
      'AnimatedPoint.ts': `
import { Animated } from 'react-native';

const AnimatedWithChildren = Object.getPrototypeOf(
  Animated.ValueXY,
) as typeof Animated.AnimatedWithChildren;

export class AnimatedPoint extends AnimatedWithChildren {
  addListener(callback?: (value: { type: 'Point'; coordinates: [number, number] }) => void): string {
    callback?.({ type: 'Point', coordinates: [0, 0] });
    return '1';
  }
}
`,
    };

    const ported = portSource(
      'maplibre-animated-point-listener',
      files,
      PORT_TARGET.react,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('lowers Animated.WithAnimatedObject and lets createAnimatedComponent accept AnimatedNode props', () => {
    const files = {
      'index.ts': `export { Demo } from './Demo';`,
      'Demo.tsx': `
import React from 'react';
import { Animated as RNAnimated } from 'react-native';

interface RawProps {
  data: string | { type: 'Point'; coordinates: [number, number] };
}

function RawSource(_props: RawProps) {
  return null;
}

const AnimatedSource = RNAnimated.createAnimatedComponent(RawSource);

export function Demo(data: { type: 'Point'; coordinates: [number, number] }) {
  return (
    <AnimatedSource
      data={data as RNAnimated.WithAnimatedObject<{ type: 'Point'; coordinates: [number, number] }>}
    />
  );
}
`,
    };

    const ported = portSource(
      'maplibre-with-animated-object',
      files,
      PORT_TARGET.react,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('retypes Component<ComponentProps<typeof NativeSpec>> & ReactNativeElement refs to IHostInstance for Commands', () => {
    const files = {
      'index.ts': `export { Annotation, type NativeAnnotationRef } from './Annotation';`,
      'PointAnnotationNativeComponent.ts': `
import {
  codegenNativeComponent,
  codegenNativeCommands,
  type HostComponent,
  type ViewProps,
} from 'react-native';

export interface NativeProps extends ViewProps {
  id: string;
}

interface NativeCommands {
  refresh: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;
}

export const Commands: NativeCommands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['refresh'],
});

export default codegenNativeComponent<NativeProps>(
  'MLRNPointAnnotation',
) as HostComponent<NativeProps>;
`,
      'Annotation.tsx': `
import { Component, type ComponentProps, useRef } from 'react';
import type { ReactNativeElement } from 'react-native';
import PointAnnotationNativeComponent, {
  Commands,
} from './PointAnnotationNativeComponent';

export type NativeAnnotationRef = Component<
  ComponentProps<typeof PointAnnotationNativeComponent>
> &
  ReactNativeElement;

export function Annotation() {
  const nativeRef = useRef<NativeAnnotationRef>(null);
  if (nativeRef.current) {
    Commands.refresh(nativeRef.current);
  }
  return <PointAnnotationNativeComponent id="a" ref={nativeRef} />;
}
`,
    };

    const ported = portSource(
      'maplibre-native-command-ref',
      files,
      PORT_TARGET.react,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('accepts Symbiote NativeSyntheticEvent handlers spread onto a codegen NativeComponent', () => {
    const files = {
      'index.ts': `export { MapView } from './Map';`,
      'MapViewNativeComponent.ts': `
import {
  codegenNativeComponent,
  type CodegenTypes,
  type HostComponent,
  type ViewProps,
} from 'react-native';

type NativePressEvent = { lngLat: [number, number] };

export interface NativeProps extends ViewProps {
  onPress?: CodegenTypes.BubblingEventHandler<NativePressEvent>;
}

export default codegenNativeComponent<NativeProps>(
  'MLRNMapView',
) as HostComponent<NativeProps>;
`,
      'TextureMapViewNativeComponent.ts': `
import {
  codegenNativeComponent,
  type CodegenTypes,
  type HostComponent,
  type ViewProps,
} from 'react-native';

type NativePressEvent = { lngLat: [number, number] };

export interface NativeProps extends ViewProps {
  onPress?: CodegenTypes.BubblingEventHandler<NativePressEvent>;
}

export default codegenNativeComponent<NativeProps>(
  'MLRNTextureMapView',
) as HostComponent<NativeProps>;
`,
      'Map.tsx': `
import { type ReactElement, useMemo } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';
import MapViewNativeComponent from './MapViewNativeComponent';
import TextureMapViewNativeComponent from './TextureMapViewNativeComponent';

interface PressEvent {
  lngLat: [number, number];
}

interface MapProps extends Omit<ViewProps, 'onPress'> {
  onPress?: (event: NativeSyntheticEvent<PressEvent>) => void;
}

export function MapView(props: MapProps) {
  const { isReady, useTexture, ...rest } = props as MapProps & {
    isReady?: boolean;
    useTexture?: boolean;
  };
  const nativeProps = useMemo(() => ({ ...rest }), [rest]);
  let map: ReactElement | null = null;
  if (isReady) {
    const NativeMapView = useTexture
      ? TextureMapViewNativeComponent
      : MapViewNativeComponent;
    map = <NativeMapView {...nativeProps} />;
  }
  return map;
}
`,
    };

    const ported = portSource(
      'maplibre-native-spread-onpress',
      files,
      PORT_TARGET.react,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it.each([
    PORT_TARGET.vueTsx,
    PORT_TARGET.solid,
    PORT_TARGET.svelte,
    PORT_TARGET.vueSfc,
    PORT_TARGET.angular,
  ])('lowers imported Animated.<Component> member tags in %s', target => {
    const files = {
      'index.ts': `export { LayerAnnotation } from './LayerAnnotation';`,
      'GeoJSONSource.tsx': `
export function GeoJSONSource(props: { id?: string; data: unknown }) {
  return null;
}
`,
      'Animated.ts': `
import type { ComponentProps, ComponentType } from 'react';
import { Animated as RNAnimated } from 'react-native';
import { GeoJSONSource } from './GeoJSONSource';

export const Animated = {
  GeoJSONSource: RNAnimated.createAnimatedComponent(
    GeoJSONSource as unknown as ComponentType<
      Omit<ComponentProps<typeof GeoJSONSource>, 'data'> & {
        data: unknown;
      }
    >,
  ),
};
`,
      'LayerAnnotation.tsx': `
import { Animated } from './Animated';

export function LayerAnnotation(props: { id?: string; data: unknown }) {
  return <Animated.GeoJSONSource {...props} />;
}
`,
    };

    const ported = portSource(
      `maplibre-animated-member-tag-${target}`,
      files,
      target,
    );
    expect(statusOf(ported, 'LayerAnnotation')).toBe('ported');
  });

  it.each([PORT_TARGET.vueTsx, PORT_TARGET.vueSfc])(
    'adapts ref objects spread from useMemo onto Vue h() native views in %s',
    target => {
      const files = {
        'index.ts': `export { MapView } from './Map';`,
        'MapViewNativeComponent.ts': `
import {
  codegenNativeComponent,
  type HostComponent,
  type ViewProps,
} from 'react-native';

export interface NativeProps extends ViewProps {
  id?: string;
}

export default codegenNativeComponent<NativeProps>(
  'MLRNMapView',
) as HostComponent<NativeProps>;
`,
        'TextureMapViewNativeComponent.ts': `
import {
  codegenNativeComponent,
  type HostComponent,
  type ViewProps,
} from 'react-native';

export interface NativeProps extends ViewProps {
  id?: string;
}

export default codegenNativeComponent<NativeProps>(
  'MLRNTextureMapView',
) as HostComponent<NativeProps>;
`,
        'Map.tsx': `
import { Component, type ComponentProps, type ReactElement, useMemo, useRef } from 'react';
import type { ReactNativeElement, ViewProps } from 'react-native';
import MapViewNativeComponent from './MapViewNativeComponent';
import TextureMapViewNativeComponent from './TextureMapViewNativeComponent';

interface MapProps extends ViewProps {
  isReady?: boolean;
  useTexture?: boolean;
}

export function MapView({ isReady, useTexture, ...rest }: MapProps) {
  const nativeRef = useRef<
    Component<ComponentProps<typeof MapViewNativeComponent>> &
      ReactNativeElement
  >(null);
  const nativeProps = useMemo(
    () => ({
      ...rest,
      ref: nativeRef,
    }),
    [rest],
  );
  let map: ReactElement | null = null;
  if (isReady) {
    const NativeMapView = useTexture
      ? TextureMapViewNativeComponent
      : MapViewNativeComponent;
    map = <NativeMapView {...nativeProps} />;
  }
  return map;
}
`,
      };

      const ported = portSource(
        `maplibre-vue-spread-ref-${target}`,
        files,
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it('preserves overload return types, type predicates, and local typeof param casts in stripStatementTypes', () => {
    const carry = (names: string[]) =>
      names.every(name => name === 'Promise' || name === 'PixelPoint');
    const strip = (code: string) => {
      const ast = parse(code, {
        sourceType: 'module',
        plugins: ['typescript'],
      });
      const stmt = ast.program.body[0]!;
      return printModule(stripStatementTypes(stmt, carry));
    };

    expect(strip('function removeFeatureState(): Promise<void>;')).toBe(
      'function removeFeatureState(): Promise<void>;',
    );
    expect(
      strip(
        'const isPoint = (value: PixelPoint | PixelPoint[]): value is PixelPoint => typeof value[0] === "number";',
      ),
    ).toContain('value is PixelPoint');
    expect(
      strip(
        'const get = (target: object, prop: string | symbol) => target[prop as keyof typeof target];',
      ),
    ).toContain('prop as keyof typeof target');
  });

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
    'lowers children || <Fallback /> slot fallbacks in %s',
    target => {
      const files = {
        'index.ts': `export { UserLocation } from './UserLocation';`,
        'Puck.tsx': `export function Puck(props: { source: string }) { return null; }`,
        'UserLocation.tsx': `
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Puck } from './Puck';

export function UserLocation({ children }: { children?: ReactNode }) {
  return <View>{children || <Puck source="user" />}</View>;
}
`,
      };

      const ported = portSource(
        `maplibre-slot-fallback-or-${target}`,
        files,
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it('omits consumed ref from ...props in Svelte when forwarding to a component with another ref type', () => {
    const files = {
      'index.ts': `export { Marker } from './Marker';`,
      'ViewAnnotation.tsx': `
import { type ReactNode, type Ref, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
export interface ViewAnnotationRef { refresh(): void; }
export interface ViewAnnotationProps { id?: string; children?: ReactNode; ref?: Ref<ViewAnnotationRef>; }
export function ViewAnnotation({ ref, children }: ViewAnnotationProps) {
  const inner = useRef(null);
  useImperativeHandle(ref, () => ({ refresh: () => { void inner.current; } }));
  return <View ref={inner}>{children}</View>;
}
`,
      'Marker.tsx': `
import { type Ref, useImperativeHandle, useRef } from 'react';
import { ViewAnnotation, type ViewAnnotationRef } from './ViewAnnotation';
export interface MarkerRef { getAnimatableRef(): unknown; }
export interface MarkerProps { id?: string; ref?: Ref<MarkerRef>; }
export const Marker = ({ ref, ...props }: MarkerProps) => {
  const viewAnnotationRef = useRef<ViewAnnotationRef>(null);
  useImperativeHandle(ref, () => ({ getAnimatableRef: () => viewAnnotationRef.current }));
  return <ViewAnnotation ref={viewAnnotationRef} {...props} />;
};
`,
    };
    const ported = portSource(
      'maplibre-svelte-marker-ref',
      files,
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('narrows ref on ViewProps subtypes in Solid when the interface declares its own ref', () => {
    const files = {
      'index.ts': `export type { MarkerProps } from './Marker';`,
      'Marker.tsx': `
import type { Ref } from 'react';
import type { ViewProps } from 'react-native';
export interface MarkerRef { ping(): void; }
export interface MarkerProps extends ViewProps {
  id?: string;
  ref?: Ref<MarkerRef>;
}
`,
    };
    const ported = portSource(
      'maplibre-solid-marker-viewprops-ref',
      files,
      PORT_TARGET.solid,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it.each([PORT_TARGET.svelte, PORT_TARGET.angular])(
    'types cloneElement fallback as IDrawn so Children.map returns ReactElement[] in %s',
    target => {
      const files = {
        'index.ts': `export { cloneReactChildrenWithProps } from './utils';`,
        'utils.ts': `
import { Children, cloneElement, type ReactElement, type ReactNode } from 'react';
export function cloneReactChildrenWithProps(
  children: ReactNode,
  propsToAdd: { [key: string]: string } = {},
): ReactElement[] | null {
  if (!children) return null;
  const found = Array.isArray(children) ? children : [children];
  return Children.map(found.filter(Boolean), child => cloneElement(child, propsToAdd));
}
`,
      };
      const ported = portSource(
        `maplibre-clone-children-${target}`,
        files,
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it('types cloneElement fallback so Children.map returns JSX.Element[] in solid', () => {
    const files = {
      'index.ts': `export { cloneReactChildrenWithProps } from './utils';`,
      'utils.ts': `
import { Children, cloneElement, type ReactElement, type ReactNode } from 'react';
export function cloneReactChildrenWithProps(
  children: ReactNode,
  propsToAdd: { [key: string]: string } = {},
): ReactElement[] | null {
  if (!children) return null;
  const found = Array.isArray(children) ? children : [children];
  return Children.map(found.filter(Boolean), child => cloneElement(child, propsToAdd));
}
`,
    };
    const ported = portSource(
      'maplibre-clone-children-solid',
      files,
      PORT_TARGET.solid,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('renders filtered Children.toArray entries inside JSX in solid', () => {
    const files = {
      'index.ts': `export { ViewAnnotation } from './ViewAnnotation';`,
      'Callout.tsx': `
import { View } from 'react-native';
export function Callout() { return <View />; }
`,
      'ViewAnnotation.tsx': `
import { Children, isValidElement, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Callout } from './Callout';
export function ViewAnnotation(props: { children: ReactNode }) {
  const wrappedChildren = (() => {
    if (Platform.OS !== 'android') return props.children;
    const childArray = Children.toArray(props.children);
    const callout = childArray.find(child => isValidElement(child) && child.type === Callout);
    const otherChildren = childArray.filter(child => !isValidElement(child) || child.type !== Callout);
    return (
      <>
        <View collapsable={false}>{otherChildren}</View>
        {callout}
      </>
    );
  })();
  return <View>{wrappedChildren}</View>;
}
`,
    };
    const ported = portSource(
      'maplibre-solid-view-annotation-children',
      files,
      PORT_TARGET.solid,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('preserves early-return narrowing for getter calls in solid', () => {
    const files = {
      'index.ts': `export { UserLocation } from './UserLocation';`,
      'usePos.ts': `
export function usePos(): { coords: { lon: number; lat: number; accuracy: number; heading: number | null } } | undefined {
  return undefined;
}
`,
      'UserLocation.tsx': `
import { useMemo } from 'react';
import { View } from 'react-native';
import { usePos } from './usePos';
function Marker(props: { lngLat: [number, number]; accuracy?: number; heading?: number }) {
  return <View />;
}
export function UserLocation(props: { accuracy?: boolean; heading?: boolean }) {
  const pos = usePos();
  const lngLat: [number, number] | undefined = useMemo(() => {
    return pos?.coords ? [pos.coords.lon, pos.coords.lat] : undefined;
  }, [pos?.coords]);
  if (!lngLat || !pos) {
    return null;
  }
  return (
    <Marker
      lngLat={lngLat}
      accuracy={props.accuracy ? pos.coords.accuracy : undefined}
      heading={props.heading ? (pos.coords.heading ?? undefined) : undefined}
    />
  );
}
`,
    };
    const ported = portSource(
      'maplibre-solid-user-location-narrow',
      files,
      PORT_TARGET.solid,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  });

  it('supports conditional extends-literal props helpers in angular', () => {
    const files = {
      'index.ts': `export { Layer } from './Layer';`,
      'Layer.tsx': `
import { View } from 'react-native';
type OptionalId<T> = T extends { id: string } ? Omit<T, 'id'> & { id?: string } : T;
type OptionalSource<T> = T extends { source: string } ? Omit<T, 'source'> & { source?: string } : T;
interface BaseSpec { id: string; source: string; type: string; }
type LayerProps = OptionalSource<OptionalId<BaseSpec>> & { beforeId?: string };
export function Layer(_props: LayerProps) {
  return <View />;
}
`,
    };
    const ported = portSource(
      'maplibre-angular-layer-conditional-props',
      files,
      PORT_TARGET.angular,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('allows an early-return null guard around a multi-child fragment in angular', () => {
    const files = {
      'index.ts': `export { UserLocation } from './UserLocation';`,
      'Images.tsx': `
import { View } from 'react-native';
export function Images(_props: { name: string }) { return <View />; }
`,
      'LayerAnnotation.tsx': `
import type { ReactNode } from 'react';
import { View } from 'react-native';
export function LayerAnnotation(props: { lngLat: [number, number]; children?: ReactNode }) {
  return <View>{props.children}</View>;
}
`,
      'usePos.ts': `
export function usePos(): { coords: { lon: number; lat: number } } | undefined {
  return undefined;
}
`,
      'Puck.tsx': `
import { View } from 'react-native';
export function Puck(_props: { lon: number; accuracy?: number }) { return <View />; }
`,
      'UserLocation.tsx': `
import { type ReactNode, useMemo } from 'react';
import { View } from 'react-native';
import { Images } from './Images';
import { LayerAnnotation } from './LayerAnnotation';
import { Puck } from './Puck';
import { usePos } from './usePos';
export function UserLocation(props: { heading?: boolean; accuracy?: boolean; children?: ReactNode }) {
  const pos = usePos();
  const lngLat: [number, number] | undefined = useMemo(() => {
    return pos ? [pos.coords.lon, pos.coords.lat] : undefined;
  }, [pos]);
  if (!lngLat || !pos) {
    return null;
  }
  return (
    <>
      {props.heading && <Images name="heading" />}
      <LayerAnnotation lngLat={lngLat}>
        {props.children || <Puck lon={pos.coords.lon} accuracy={props.accuracy ? pos.coords.lat : undefined} />}
      </LayerAnnotation>
    </>
  );
}
`,
    };
    const ported = portSource(
      'maplibre-angular-user-location-fragment',
      files,
      PORT_TARGET.angular,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('narrows typeof guards inside drawn props computeds in angular', () => {
    const files = {
      'index.ts': `export { UserLocationPuck } from './UserLocationPuck';`,
      'Layer.tsx': `
import { View } from 'react-native';
export function Layer(_props: { radius: number }) { return <View />; }
`,
      'UserLocationPuck.tsx': `
import { Layer } from './Layer';
export function UserLocationPuck({ accuracy }: { accuracy?: number }) {
  return (
    <>
      {typeof accuracy === 'number' && <Layer radius={accuracy * 100} />}
    </>
  );
}
`,
    };
    const ported = portSource(
      'maplibre-angular-puck-typeof-guard',
      files,
      PORT_TARGET.angular,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('supports conditional JSX local child with Children.count inside a native view in angular', () => {
    const files = {
      'index.ts': `export { Callout } from './Callout';`,
      'CalloutNativeComponent.ts': `
import type { ViewProps } from 'react-native';
import { codegenNativeComponent } from 'react-native';
export interface NativeProps extends ViewProps {}
export default codegenNativeComponent<NativeProps>('MLRNCallout');
`,
      'Callout.tsx': `
import { Children } from 'react';
import { Animated, Text, View, type ViewProps } from 'react-native';
import CalloutNativeComponent from './CalloutNativeComponent';
export interface CalloutProps extends ViewProps { title?: string; }
export function Callout({ title, children, ...props }: CalloutProps) {
  const calloutContent =
    Children.count(children) > 0 ? (
      <Animated.View {...props}>{children}</Animated.View>
    ) : (
      <Animated.View {...props}>
        <View>
          <Text>{title}</Text>
        </View>
      </Animated.View>
    );
  return <CalloutNativeComponent>{calloutContent}</CalloutNativeComponent>;
}
`,
    };
    const ported = portSource(
      'maplibre-angular-callout-children',
      files,
      PORT_TARGET.angular,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('supports Platform.OS branch returning a native view wrapping View and children in angular', () => {
    const files = {
      'index.ts': `export { Marker } from './Marker';`,
      'ViewAnnotation.tsx': `
import type { ReactNode } from 'react';
import { View } from 'react-native';
export function ViewAnnotation(props: { id?: string; children?: ReactNode }) {
  return <View>{props.children}</View>;
}
`,
      'MarkerViewNativeComponent.ts': `
import type { ViewProps } from 'react-native';
import { codegenNativeComponent } from 'react-native';
export interface NativeProps extends ViewProps { id?: string; }
export default codegenNativeComponent<NativeProps>('MLRNMarkerView');
`,
      'Marker.tsx': `
import type { ReactElement } from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import { ViewAnnotation } from './ViewAnnotation';
import MarkerViewNativeComponent from './MarkerViewNativeComponent';
export interface MarkerProps extends ViewProps { id?: string; children: ReactElement; }
export function Marker({ id, ...props }: MarkerProps) {
  if (Platform.OS === 'ios') {
    return <ViewAnnotation id={id} {...props} />;
  }
  return (
    <MarkerViewNativeComponent id={id} {...props}>
      <View collapsable={false}>
        {props.children}
      </View>
    </MarkerViewNativeComponent>
  );
}
`,
    };
    const ported = portSource(
      'maplibre-angular-marker-native-view',
      files,
      PORT_TARGET.angular,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('supports Children.toArray find/filter partitioning inside a native view in angular', () => {
    const files = {
      'index.ts': `export { ViewAnnotation } from './ViewAnnotation';`,
      'Callout.tsx': `
import type { ReactNode } from 'react';
import { View } from 'react-native';
export function Callout(props: { children?: ReactNode }) {
  return <View>{props.children}</View>;
}
`,
      'PointAnnotationNativeComponent.ts': `
import type { ViewProps } from 'react-native';
import { codegenNativeComponent } from 'react-native';
export interface NativeProps extends ViewProps {}
export default codegenNativeComponent<NativeProps>('MLRNPointAnnotation');
`,
      'ViewAnnotation.tsx': `
import { Children, isValidElement, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Callout } from './Callout';
import PointAnnotationNativeComponent from './PointAnnotationNativeComponent';
export function ViewAnnotation(props: { children?: ReactNode }) {
  const wrappedChildren = (() => {
    if (Platform.OS !== 'android') {
      return props.children;
    }
    const childArray = Children.toArray(props.children);
    const callout = childArray.find(
      child => isValidElement(child) && child.type === Callout,
    );
    const otherChildren = childArray.filter(
      child => !isValidElement(child) || child.type !== Callout,
    );
    return (
      <>
        <View collapsable={false}>{otherChildren}</View>
        {callout}
      </>
    );
  })();
  return (
    <PointAnnotationNativeComponent>
      {wrappedChildren}
    </PointAnnotationNativeComponent>
  );
}
`,
    };
    const ported = portSource(
      'maplibre-angular-view-annotation-partition',
      files,
      PORT_TARGET.angular,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
