import { join } from 'node:path';
import { createElement, type FunctionComponent } from 'react';
import { describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/react';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const REFRESH_VIEW_NAME = 'PullToRefreshView';

const files = {
  'index.tsx': `
    import React from 'react';
    import {
      FlatList as RNFlatList,
      RefreshControl,
      ScrollView,
      View,
    } from 'react-native';

    import type { ScrollViewProps } from 'react-native';

    function GestureScroll({
      refreshControl,
      children,
      ...rest
    }: ScrollViewProps) {
      return (
        <ScrollView
          {...rest}
          testID="gesture-scroll"
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      );
    }

    export function CustomScrollApp() {
      const control = <RefreshControl refreshing={false} onRefresh={() => {}} />;
      return (
        <RNFlatList
          data={[{ key: 'one' }]}
          renderItem={() => <View testID="row" />}
          renderScrollComponent={props => <GestureScroll {...props} />}
          refreshControl={React.cloneElement(control, { refreshing: true })}
        />
      );
    }

    export function DirectSpreadScrollApp() {
      const control = <RefreshControl refreshing={true} onRefresh={() => {}} />;
      return (
        <RNFlatList
          data={[{ key: 'one' }]}
          renderItem={() => <View testID="spread-row" />}
          renderScrollComponent={props => (
            <ScrollView {...props} testID="direct-spread-scroll" />
          )}
          refreshControl={control}
        />
      );
    }

    export function OverridePrecedenceApp() {
      const custom = (
        <RefreshControl
          refreshing={true}
          progressViewOffset={24}
          onRefresh={() => {}}
        />
      );
      return (
        <RNFlatList
          data={[{ key: 'one' }]}
          renderItem={() => <View testID="override-row" />}
          onRefresh={() => {}}
          refreshing={false}
          progressViewOffset={4}
          refreshControl={custom}
        />
      );
    }

    export function SpreadOrderApp() {
      const before = {
        refreshControl: (
          <RefreshControl
            refreshing={false}
            progressViewOffset={10}
            onRefresh={() => {}}
          />
        ),
      };
      const after = (
        <RefreshControl
          refreshing={true}
          progressViewOffset={30}
          onRefresh={() => {}}
        />
      );
      return (
        <View>
          <ScrollView testID="explicit-wins" {...before} refreshControl={after}>
            <View testID="explicit-child" />
          </ScrollView>
          <ScrollView testID="spread-wins" refreshControl={after} {...before}>
            <View testID="spread-child" />
          </ScrollView>
          <ScrollView testID="no-spread" refreshControl={after}>
            <View testID="plain-child" />
          </ScrollView>
        </View>
      );
    }
  `,
};

function mountAndInspect(
  rootTag: number,
  component: FunctionComponent,
  inspect: (helpers: {
    findByTestId: (
      testID: string,
    ) => ReturnType<ReturnType<typeof createLiveTree>['findLive']>;
    findRefreshIn: (
      testID: string,
    ) => ReturnType<ReturnType<typeof createLiveTree>['findLive']>;
    live: ReturnType<typeof createLiveTree>;
  }) => void,
) {
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const findByTestId = (testID: string) =>
    live.findLive(live.appRoot(), node => node.props.testID === testID);
  const findRefreshIn = (testID: string) => {
    const host = findByTestId(testID);
    if (!host) return undefined;
    return live.findLive(
      host.handle,
      node => node.viewName === REFRESH_VIEW_NAME,
    );
  };
  try {
    mount(rootTag, createElement(component));
    inspect({ findByTestId, findRefreshIn, live });
  } finally {
    unmount(rootTag);
  }
}

describe('scroll renderer and refreshControl propagation in React ports', () => {
  const ported = portSource('scroll-renderer', files, PORT_TARGET.react);

  it('typechecks the ported module', () => {
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('mounts the ported scroll renderer with list cells and the cloned refresh control', async () => {
    const { CustomScrollApp }: { CustomScrollApp: FunctionComponent } =
      await import(/* @vite-ignore */ join(ported.outDir, 'index.tsx'));
    mountAndInspect(
      90_831,
      CustomScrollApp,
      ({ findByTestId, findRefreshIn }) => {
        expect(findByTestId('row')).toBeDefined();
        expect(findByTestId('gesture-scroll')).toBeDefined();
        expect(findRefreshIn('gesture-scroll')?.payload.refreshing).toBe(true);
      },
    );
  });

  it('preserves both refreshControl and children when renderScrollComponent spreads props', async () => {
    const {
      DirectSpreadScrollApp,
    }: { DirectSpreadScrollApp: FunctionComponent } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.tsx')
    );
    mountAndInspect(
      90_832,
      DirectSpreadScrollApp,
      ({ findByTestId, findRefreshIn }) => {
        expect(findByTestId('spread-row')).toBeDefined();
        expect(findByTestId('direct-spread-scroll')).toBeDefined();
        expect(findRefreshIn('direct-spread-scroll')?.payload.refreshing).toBe(
          true,
        );
      },
    );
  });

  it('prefers explicit refreshControl over auto-generated onRefresh control', async () => {
    const {
      OverridePrecedenceApp,
    }: { OverridePrecedenceApp: FunctionComponent } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.tsx')
    );
    mountAndInspect(90_833, OverridePrecedenceApp, ({ findByTestId, live }) => {
      expect(findByTestId('override-row')).toBeDefined();
      const refresh = live.findLive(
        live.appRoot(),
        node => node.viewName === REFRESH_VIEW_NAME,
      );
      expect(refresh?.payload.refreshing).toBe(true);
      expect(refresh?.payload.progressViewOffset).toBe(24);
    });
  });

  it('preserves JSX spread order for refreshControl and lowers non-spread refreshControl to a child', async () => {
    const { SpreadOrderApp }: { SpreadOrderApp: FunctionComponent } =
      await import(/* @vite-ignore */ join(ported.outDir, 'index.tsx'));
    mountAndInspect(
      90_834,
      SpreadOrderApp,
      ({ findByTestId, findRefreshIn }) => {
        expect(findByTestId('explicit-child')).toBeDefined();
        expect(findRefreshIn('explicit-wins')?.payload.progressViewOffset).toBe(
          30,
        );

        expect(findByTestId('spread-child')).toBeDefined();
        expect(findRefreshIn('spread-wins')?.payload.progressViewOffset).toBe(
          10,
        );

        expect(findByTestId('plain-child')).toBeDefined();
        expect(findRefreshIn('no-spread')?.payload.progressViewOffset).toBe(30);
      },
    );
  });
});
