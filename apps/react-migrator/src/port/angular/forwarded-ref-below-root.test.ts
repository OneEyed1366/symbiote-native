// Forwarded refs below the root in Angular: nested components and memoized combined host refs
import '@angular/compiler';
import { Component, ViewChild, signal } from '@angular/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const nestedComponentFiles = {
  'Wrapper.tsx': [
    "import type { ReactNode } from 'react';",
    "import { View } from 'react-native';",
    'export function Wrapper(props: { children?: ReactNode }) {',
    '  return <View testID="wrapper">{props.children}</View>;',
    '}',
  ].join('\n'),
  'Inner.tsx': [
    "import type { ReactNode, Ref } from 'react';",
    "import { View } from 'react-native';",
    'export function Inner(props: { children?: ReactNode; ref?: Ref<unknown> }) {',
    '  return <View ref={props.ref} testID="inner">{props.children}</View>;',
    '}',
  ].join('\n'),
  'index.tsx': [
    "import type { ComponentRef, ReactNode, Ref } from 'react';",
    "import { View } from 'react-native';",
    "import { Inner } from './Inner';",
    "import { Wrapper } from './Wrapper';",
    'type Props = { children?: ReactNode; ref?: Ref<ComponentRef<typeof View> | null> };',
    'export function Outer(props: Props) {',
    '  const { children, ...rest } = props;',
    '  return (',
    '    <Wrapper>',
    '      <Inner {...rest} ref={props.ref}>{children}</Inner>',
    '    </Wrapper>',
    '  );',
    '}',
  ].join('\n'),
};

const nestedPort = portSource(
  'angular-forwarded-ref-nested-component',
  nestedComponentFiles,
  PORT_TARGET.angular,
);
const isNestedPorted = statusOf(nestedPort, 'Outer') === 'ported';
const nestedAotDir = `${nestedPort.outDir}-aot`;
if (isNestedPorted) {
  buildAngularPort(
    nestedPort.outDir,
    ['Wrapper.ts', 'Inner.ts', 'index.ts'],
    nestedAotDir,
  );
}
const nestedLoaded = isNestedPorted
  ? await import(/* @vite-ignore */ `${nestedAotDir}/index.js`)
  : { Outer: class {} };

const memoizedHostFiles = {
  'MemoWrapper.tsx': [
    "import type { ReactNode } from 'react';",
    "import { View } from 'react-native';",
    'export function MemoWrapper(props: { children?: ReactNode }) {',
    '  return <View testID="wrapper">{props.children}</View>;',
    '}',
  ].join('\n'),
  'index.tsx': [
    "import { type ComponentRef, type Ref, useMemo, useRef } from 'react';",
    "import { Text } from 'react-native';",
    "import { MemoWrapper } from './MemoWrapper';",
    'type TextRef = Ref<ComponentRef<typeof Text> | null> & { rngh?: boolean };',
    'type Props = { ref?: Ref<ComponentRef<typeof Text> | null>; testID?: string };',
    'export function Label(props: Props) {',
    '  const { ref, ...rest } = props;',
    '  const textRef = useRef<ComponentRef<typeof Text> | null>(null);',
    '  const refHandler = useMemo(() => {',
    '    const handler: TextRef = (node: ComponentRef<typeof Text> | null) => {',
    '      textRef.current = node;',
    '      if (!ref) return;',
    "      if (typeof ref === 'function') ref(node);",
    '      else ref.current = node;',
    '    };',
    '    handler.rngh = true;',
    '    return handler;',
    '  }, [ref]);',
    '  return <MemoWrapper><Text ref={refHandler} {...rest} /></MemoWrapper>;',
    '}',
  ].join('\n'),
};

const memoPort = portSource(
  'angular-forwarded-ref-memoized-host',
  memoizedHostFiles,
  PORT_TARGET.angular,
);
const isMemoPorted = statusOf(memoPort, 'Label') === 'ported';
const memoAotDir = `${memoPort.outDir}-aot`;
if (isMemoPorted) {
  buildAngularPort(memoPort.outDir, ['MemoWrapper.ts', 'index.ts'], memoAotDir);
}
const memoLoaded = isMemoPorted
  ? await import(/* @vite-ignore */ `${memoAotDir}/index.js`)
  : { Label: class {} };

const ROOT_TAG = 90_912;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

type INodeHandle = { setNativeProps: (props: Record<string, unknown>) => void };
let activeOuter: INodeHandle | undefined;
let activeLabel: INodeHandle | undefined;
const shown = signal(true);

@Component({
  selector: 'nested-fwd-ref-app',
  standalone: true,
  imports: [nestedLoaded.Outer],
  template: '@if (shown()) { <Outer #outer /> }',
})
class NestedFwdRefApp {
  readonly shown = shown;
  @ViewChild('outer')
  set outer(value: INodeHandle | undefined) {
    activeOuter = value;
  }
}
registerComposedComponent('nested-fwd-ref-app');

@Component({
  selector: 'memo-fwd-ref-app',
  standalone: true,
  imports: [memoLoaded.Label],
  template: '@if (shown()) { <Label #label testID="label-node"></Label> }',
})
class MemoFwdRefApp {
  readonly shown = shown;
  @ViewChild('label')
  set label(value: INodeHandle | undefined) {
    activeLabel = value;
  }
}
registerComposedComponent('memo-fwd-ref-app');

describe('forwarded refs below the root in Angular', () => {
  afterEach(() => {
    activeOuter = undefined;
    activeLabel = undefined;
    shown.set(true);
    unmount(ROOT_TAG);
  });

  it('forwards a ref to a nested component below a wrapper and cleans up on unmount', async () => {
    expect(statusOf(nestedPort, 'Outer')).toBe('ported');
    expect(typecheckPort(nestedPort.outDir, PORT_TARGET.angular)).toEqual([]);
    fabric.reset();
    shown.set(true);
    mount(ROOT_TAG, NestedFwdRefApp);
    await tick();
    await tick();
    activeOuter?.setNativeProps({ testID: 'nested-marked' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'nested-marked',
    );
    expect(marked).toHaveLength(1);
    const innerHandle = marked[0]!.handle;

    const detached = activeOuter;
    shown.set(false);
    await tick();
    await tick();
    expect(() =>
      detached?.setNativeProps({ testID: 'stale-nested' }),
    ).not.toThrow();
    await tick();
    expect(live.nodeOf(innerHandle).props.testID).toBe('nested-marked');
    expect(
      live.findAllLive(live.appRoot(), node => node.viewName !== '#surface'),
    ).toEqual([]);
  });

  it('lowers a memoized combined ref on a nested host tag and cleans up on unmount', async () => {
    expect(statusOf(memoPort, 'Label')).toBe('ported');
    expect(typecheckPort(memoPort.outDir, PORT_TARGET.angular)).toEqual([]);
    fabric.reset();
    shown.set(true);
    mount(ROOT_TAG, MemoFwdRefApp);
    await tick();
    await tick();
    activeLabel?.setNativeProps({ testID: 'memo-marked' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'memo-marked',
    );
    expect(marked).toHaveLength(1);
    const textHandle = marked[0]!.handle;

    const detached = activeLabel;
    shown.set(false);
    await tick();
    await tick();
    expect(() =>
      detached?.setNativeProps({ testID: 'stale-memo' }),
    ).not.toThrow();
    await tick();
    expect(live.nodeOf(textHandle).props.testID).toBe('memo-marked');
    expect(
      live.findAllLive(live.appRoot(), node => node.viewName !== '#surface'),
    ).toEqual([]);
  });
});
