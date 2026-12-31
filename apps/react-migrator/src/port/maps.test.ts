import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

describe('maps wave2a react root causes', () => {
  it('keeps projected ViewProps alias on one line when the file contains @ts-ignore', () => {
    const files = {
      'index.ts': `export { Circle } from './Circle';`,
      'Circle.tsx': `
import * as React from 'react';
import {
  StyleSheet,
  type NativeSyntheticEvent,
  type ViewProps,
} from 'react-native';

export type CircleProps = ViewProps & {
  radius: number;
  onPress?: (event: NativeSyntheticEvent<null>) => void;
};

export class Circle extends React.Component<CircleProps> {
  // @ts-ignore
  render() {
    return null;
  }
}

export const styles = StyleSheet.create({});
`,
    };

    const ported = portSource('maps-viewprops-newline', files, PORT_TARGET.react);
    const out = readFileSync(join(ported.outDir, 'Circle.tsx'), 'utf8');
    expect(out).toMatch(/\btype ViewProps = Omit<_ViewProps,/);
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('retypes Animated.AnimatedComponent<typeof C> for value and type-only RN Animated imports', () => {
    const files = {
      'index.ts': `export { Marker, MapBox } from './MapAnimated';`,
      'MapAnimated.tsx': `
import * as React from 'react';
import { Animated, Platform } from 'react-native';

export class Marker extends React.Component<{ label?: string }> {
  static Animated: Animated.AnimatedComponent<typeof Marker>;
  render() {
    return Platform.OS === 'ios' ? null : null;
  }
}

Marker.Animated = Animated.createAnimatedComponent(Marker);

export { MapBox } from './MapBox';
`,
      'MapBox.tsx': `
import * as React from 'react';
import { type Animated, Animated as RNAnimated } from 'react-native';

export class MapBox extends React.Component<{ zoom?: number }> {
  static Animated: Animated.AnimatedComponent<typeof MapBox>;
  render() {
    return null;
  }
}

export const AnimatedMapBox = RNAnimated.createAnimatedComponent(MapBox);
MapBox.Animated = AnimatedMapBox;
`,
    };

    const ported = portSource('maps-animated-static', files, PORT_TARGET.react);
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('omits ref from intersection RHS when a type alias declares its own ref member', () => {
    const files = {
      'index.ts': `export { type MarkerNativeProps, type MapNativeProps } from './MarkerProps';`,
      'MarkerProps.ts': `
import type * as React from 'react';
import type { ViewProps } from 'react-native';

type Modify<T, R> = Omit<T, keyof R> & R;

export type MarkerBaseProps = ViewProps & {
  title?: string;
};

type OmittedProps = Omit<MarkerBaseProps, 'title'>;

export type MarkerNativeProps = Modify<OmittedProps, { id?: string }> & {
  ref: React.RefObject<{ id: string } | null>;
};

export type MapNativeProps = Omit<MarkerBaseProps, 'title'> & {
  ref: React.RefObject<{ zoom: number } | null>;
};
`,
    };

    const ported = portSource('maps-ref-intersection', files, PORT_TARGET.react);
    const out = readFileSync(join(ported.outDir, 'MarkerProps.ts'), 'utf8');
    expect(out).toMatch(/Omit<Modify<OmittedProps, \{\s*id\?: string;\s*\}>, ['"]ref['"]>/);
    expect(out).not.toMatch(/Omit<MarkerBaseProps, ['"]title['"]> &/);
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('retypes unparameterized React.ElementRef<React.ComponentType> in codegen specs', () => {
    const files = {
      'index.ts': `export { Commands } from './specs/NativeComponentMarker';`,
      'specs/NativeComponentMarker.ts': `
import type { HostComponent, ViewProps } from 'react-native';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
import codegenNativeCommands from 'react-native/Libraries/Utilities/codegenNativeCommands';

export interface NativeProps extends ViewProps {
  title?: string;
}

interface NativeCommands {
  showCallout: (viewRef: React.ElementRef<React.ComponentType>) => void;
}

export const Commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['showCallout'],
});

export default codegenNativeComponent<NativeProps>('RNMapsMarker') as HostComponent<NativeProps>;
`,
    };

    const ported = portSource('maps-spec-element-ref', files, PORT_TARGET.react);
    const out = readFileSync(
      join(ported.outDir, 'specs/NativeComponentMarker.ts'),
      'utf8',
    );
    expect(out).not.toContain('React.ElementRef<React.ComponentType>');
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('projects codegen spec event types to INativeSyntheticEvent in React ports', () => {
    const files = {
      'index.ts': `export { MapBox } from './MapBox';`,
      'specs/NativeComponentMap.ts': `
import type { HostComponent, ViewProps } from 'react-native';
import type { DirectEventHandler } from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';

export interface MapFabricNativeProps extends ViewProps {
  onMapReady?: DirectEventHandler<null>;
}

export default codegenNativeComponent<MapFabricNativeProps>('RNMapsMap') as HostComponent<MapFabricNativeProps>;
`,
      'MapBox.tsx': `
import * as React from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';
import FabricMap, { type MapFabricNativeProps } from './specs/NativeComponentMap';

export interface MapBoxProps extends ViewProps {
  onReady?: (event: NativeSyntheticEvent<null>) => void;
}

export class MapBox extends React.Component<MapBoxProps> {
  private handleMapReady = (event: NativeSyntheticEvent<any>) => {
    this.props.onReady?.(event);
  };

  render() {
    const props: MapFabricNativeProps = {
      onMapReady: this.handleMapReady,
    };
    return <FabricMap {...props} />;
  }
}
`,
    };

    const ported = portSource('maps-codegen-event', files, PORT_TARGET.react);
    const out = readFileSync(join(ported.outDir, 'MapBox.tsx'), 'utf8');
    expect(out).toContain('INativeSyntheticEvent<Payload>');
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });
});
