// Headless tests for lowering `FlatList` `renderScrollComponent` JSX into a Svelte snippet

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('types the scroll props after moving an inline renderer to a snippet', () => {
  const port = portSource(
    'svelte-scroll-params',
    {
      'index.tsx': `
      import { FlatList, ScrollView } from 'react-native';
      export function Rows() {
        return <FlatList data={[]} renderScrollComponent={scroll => <ScrollView {...scroll} />} />;
      }`,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'Rows')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
});

const LEGACY_SOURCE = `
  import * as React from 'react';
  import { FlatList as RNFlatList } from 'react-native';
  import { LegacyScrollView } from './LegacyScrollView';
  const toArray = (value: unknown) => (Array.isArray(value) ? value : [value]);
  export const LegacyFlatList = (props: any) => {
    const refreshControlGestureRef = React.useRef(null);
    const { waitFor, refreshControl, ...rest } = props;
    const flatListProps = rest;
    const scrollViewProps = {};
    return (
      <RNFlatList
        {...flatListProps}
        renderScrollComponent={(scrollProps: any) => (
          <LegacyScrollView
            {...{
              ...scrollProps,
              ...scrollViewProps,
              waitFor: [...toArray(waitFor ?? []), refreshControlGestureRef],
            }}
          />
        )}
        refreshControl={refreshControl}
      />
    );
  };
`;

const V3_SOURCE = `
  import * as React from 'react';
  import { FlatList as RNFlatList } from 'react-native';
  import { ScrollView } from './ScrollView';
  export const FlatList = (props: any) => {
    const { refreshControl, ref, onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER, ...rest } = props;
    const updateGesture = (gesture: unknown) => {
      onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?.(gesture);
    };
    const flatListProps = rest;
    const scrollViewProps = {};
    return (
      <RNFlatList
        ref={ref}
        {...flatListProps}
        renderScrollComponent={(scrollProps: any) => (
          <ScrollView
            onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={updateGesture}
            {...{
              ...scrollProps,
              ...scrollViewProps,
            }}
          />
        )}
        refreshControl={refreshControl}
      />
    );
  };
`;

function compileSvelte(code: string, filename: string): void {
  const result = compile(code, {
    filename,
    generate: 'client',
    fragments: 'tree',
    css: 'external',
  });
  expect(result.js.code.length).toBeGreaterThan(0);
}

it('lowers LegacyFlatList renderScrollComponent JSX to a compilable Svelte snippet', () => {
  const ported = portSource(
    'legacy-flat-list',
    {
      'index.ts': "export * from './GestureComponents';",
      'LegacyScrollView.tsx': 'export const LegacyScrollView = () => null;',
      'GestureComponents.tsx': LEGACY_SOURCE,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(ported, 'LegacyFlatList')).toBe('ported');
  const file = join(ported.outDir, 'LegacyFlatList.svelte');
  expect(existsSync(file)).toBe(true);
  const code = readFileSync(file, 'utf8');
  expect(code).toContain('{#snippet ');
  expect(code).toContain('renderScrollComponent={');
  expect(code).toContain('<LegacyScrollView');
  expect(code).toContain('waitFor');
  expect(code).toContain('refreshControl={refreshControl}');
  compileSvelte(code, 'LegacyFlatList.svelte');
});

it('lowers v3 FlatList renderScrollComponent JSX to a compilable Svelte snippet', () => {
  const ported = portSource(
    'v3-flat-list',
    {
      'index.ts': "export * from './GestureComponents';",
      'ScrollView.tsx': 'export const ScrollView = () => null;',
      'GestureComponents.tsx': V3_SOURCE,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(ported, 'FlatList')).toBe('ported');
  const file = join(ported.outDir, 'FlatList.svelte');
  expect(existsSync(file)).toBe(true);
  const code = readFileSync(file, 'utf8');
  expect(code).toContain('{#snippet ');
  expect(code).toContain('renderScrollComponent={');
  expect(code).toContain('<ScrollView');
  expect(code).toContain('onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER');
  expect(code).toContain('refreshControl={refreshControl}');
  compileSvelte(code, 'FlatList.svelte');
});
