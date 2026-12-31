import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const source = `
import * as React from 'react';
import { ScrollView, RefreshControl } from 'react-native';
type RefreshProps = { refreshing: boolean; block?: string; testID?: string };
function Refresh(props: RefreshProps) {
  return <RefreshControl refreshing={props.refreshing} testID={props.block} />;
}
function Scroller(props: { refreshControl?: React.ReactElement<RefreshProps> }) {
  const { refreshControl } = props;
  return <ScrollView testID="scroll" refreshControl={refreshControl ? React.cloneElement(refreshControl, { block: 'gesture' }) : undefined} />;
}
export function App() {
  return <Scroller refreshControl={<Refresh refreshing={false} />} />;
}
`;
const port = portSource(
  'solid-refresh-clone-runtime',
  { 'index.tsx': source },
  PORT_TARGET.solid,
);
const built: { App: () => JSX.Element } = await import(
  /* @vite-ignore */ join(port.outDir, 'index.tsx')
);
const fabric = installRecordingFabric();
const root = 91_722;
afterEach(() => unmount(root));

it('clones a refresh element before drawing it under the scroll host', async () => {
  mount(root, built.App);
  await new Promise(resolve => setTimeout(resolve, 0));
  const committed = (name: string) =>
    fabric
      .findAll(node => node.viewName === name)
      .find(node => fabric.committedRecordOf(node.handle) !== undefined);
  expect(committed('RCTScrollView')).toBeDefined();
  const refresh = fabric
    .findAll(
      node =>
        node.viewName === 'PullToRefreshView' &&
        node.props.testID === 'gesture',
    )
    .find(node => fabric.committedRecordOf(node.handle) !== undefined);
  expect(refresh).toBeDefined();
});
