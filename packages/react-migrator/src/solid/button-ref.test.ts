import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createComponent, createSignal, type Component } from 'solid-js';
import { flushScheduledCommits, mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { afterAll, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portPackage, PORT_TARGET } from '../port/port-package';
import { statusOf } from '../port/rules-harness';

const ports = join(import.meta.dirname, '../../.ports');
mkdirSync(ports, { recursive: true });
const scratch = mkdtempSync(join(ports, 'solid-button-ref-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
const fabric = installRecordingFabric();
const target = PORT_TARGET.solid;

function buttonPackage(
  innerBaseBody: string,
  innerRectRef = 'this.props.innerRef',
) {
  const root = mkdtempSync(join(scratch, 'case-'));
  const source = join(root, 'in');
  mkdirSync(source);
  writeFileSync(
    join(source, 'index.tsx'),
    `
    import * as React from 'react';
    import { View } from 'react-native';

    type RefProp =
      | { current: object | null }
      | ((node: any) => void)
      | undefined;

    type BaseProps = {
      testID?: string;
      innerRef?: RefProp;
      onPress?: () => void;
    };

    export const LegacyRawButton = ({
      ref,
      ...props
    }: { testID?: string; ref?: (node: any) => void; onPress?: () => void }) => (
      <View ref={ref} {...props} />
    );

    export class InnerBaseButton extends React.Component<BaseProps> {
      override render() {
        ${innerBaseBody}
      }
    }

    export const LegacyBaseButton = ({
      ref,
      ...props
    }: Omit<BaseProps, 'innerRef'> & { ref?: RefProp }) => (
      <InnerBaseButton innerRef={ref} {...props} />
    );

    export class InnerRectButton extends React.Component<BaseProps> {
      override render() {
        const { innerRef, ...rest } = this.props;
        return (
          <LegacyBaseButton
            {...rest}
            ref={${innerRectRef}}
          />
        );
      }
    }
  `,
  );
  return portPackage(source, join(root, 'out'), target);
}

it('forwards a prop ref through class buttons to the host node and cleans it up', async () => {
  const result = buttonPackage(`
    const { innerRef, ...rest } = this.props;
    return <LegacyRawButton ref={innerRef} {...rest} />;
  `);
  expect(statusOf(result, 'InnerBaseButton')).toBe('ported');
  expect(statusOf(result, 'InnerRectButton')).toBe('ported');
  expect(typecheckPort(result.outDir, target)).toEqual([]);

  const port: {
    InnerBaseButton: Component<{
      testID?: string;
      innerRef?: { current: object | null } | ((node: object | null) => void);
    }>;
    InnerRectButton: Component<{
      testID?: string;
      innerRef?: { current: object | null } | ((node: object | null) => void);
    }>;
  } = await import(/* @vite-ignore */ join(result.outDir, result.entryOut));

  const seenA: (object | null)[] = [];
  const seenB: (object | null)[] = [];
  const [pickSecond, setPickSecond] = createSignal(false);
  const root = 90_901;

  fabric.reset();
  mount(root, () =>
    createComponent(port.InnerBaseButton, {
      testID: 'base-btn',
      get innerRef() {
        return pickSecond()
          ? (node: object | null) => {
              seenB.push(node);
            }
          : (node: object | null) => {
              seenA.push(node);
            };
      },
    }),
  );
  try {
    flushScheduledCommits();
    const baseNode = fabric.find(node => node.props.testID === 'base-btn');
    expect(baseNode).toBeDefined();
    expect(seenA).toEqual([baseNode?.handle]);
    expect(seenB).toEqual([]);

    setPickSecond(true);
    flushScheduledCommits();
    expect(seenA).toEqual([baseNode?.handle, null]);
    expect(seenB).toEqual([baseNode?.handle]);
  } finally {
    unmount(root);
  }
  expect(seenB).toEqual([baseNodeHandle(seenB[0]), null]);

  const targetObj: { current: object | null } = { current: null };
  const rectRoot = 90_902;
  fabric.reset();
  mount(rectRoot, () =>
    createComponent(port.InnerRectButton, {
      testID: 'rect-btn',
      innerRef: targetObj,
    }),
  );
  try {
    flushScheduledCommits();
    const rectNode = fabric.find(node => node.props.testID === 'rect-btn');
    expect(rectNode).toBeDefined();
    expect(targetObj.current).toBe(rectNode?.handle);
  } finally {
    unmount(rectRoot);
  }
  expect(targetObj.current).toBeNull();
});

function baseNodeHandle(value: object | null | undefined) {
  expect(value).toBeTruthy();
  return value;
}

it('refuses an arbitrary local object passed as ref to a child component', () => {
  const result = buttonPackage(
    `
    const { ...rest } = this.props;
    return <LegacyRawButton ref={this.props.innerRef} {...rest} />;
  `,
    '{}',
  );
  expect(statusOf(result, 'InnerBaseButton')).toBe('ported');
  expect(statusOf(result, 'InnerRectButton')).toBe(
    'a ref other than the forwarded one',
  );
});
