import '@angular/compiler';
import '../../slow-compile.fixture';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Component, signal } from '@angular/core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_TAG = 1;
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('conditional root elements in Angular', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
  });

  it('ports a Pressable-shaped ternary root through strict AOT and swaps branches reactively', async () => {
    const port = portSource(
      'angular-conditional-root',
      {
        'index.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          'type BranchProps = { label?: string; simultaneousWith?: unknown; requireToFail?: unknown };',
          'export const StatefulBranch = ({ label }: BranchProps) => (',
          '  <View testID={`stateful:${label ?? ""}`} />',
          ');',
          'export const TouchableBranch = ({ label }: BranchProps) => (',
          '  <View testID={`touchable:${label ?? ""}`} />',
          ');',
          'export const DispatchPressable = (props: BranchProps) => {',
          '  const usesRelations = props.simultaneousWith != null || props.requireToFail != null;',
          '  return usesRelations ? (',
          '    <StatefulBranch {...props} />',
          '  ) : (',
          '    <TouchableBranch {...props} />',
          '  );',
          '};',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'DispatchPressable')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    try {
      buildAngularPort(port.outDir, ['index.ts'], aotDir);
      const { DispatchPressable } = (await import(
        /* @vite-ignore */ pathToFileURL(join(aotDir, 'index.js')).href
      )) as { DispatchPressable: new () => Record<string, unknown> };

      const fabric = installRecordingFabric();
      const live = createLiveTree(fabric);
      fabric.reset();
      const relation = signal<unknown>(undefined);
      const label = signal('press');

      @Component({
        selector: 'ConditionalRootHost',
        standalone: true,
        imports: [DispatchPressable],
        template:
          '<DispatchPressable [label]="label()" [simultaneousWith]="relation()"></DispatchPressable>',
      })
      class ConditionalRootHost {
        label = label;
        relation = relation;
      }

      const testIds = () =>
        live
          .findAllLive(
            live.appRoot(),
            node => typeof node.props.testID === 'string',
          )
          .map(node => node.props.testID);

      mount(ROOT_TAG, ConditionalRootHost);
      await tick();
      await tick();
      expect(testIds()).toEqual(['touchable:press']);

      relation.set({ tag: 1 });
      await tick();
      await tick();
      expect(testIds()).toEqual(['stateful:press']);

      label.set('held');
      await tick();
      await tick();
      expect(testIds()).toEqual(['stateful:held']);

      relation.set(undefined);
      await tick();
      await tick();
      expect(testIds()).toEqual(['touchable:held']);
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });

  it('ports a conditional root with a null branch through strict AOT and toggles cleanly', async () => {
    const port = portSource(
      'angular-conditional-root-null',
      {
        'index.tsx': [
          "import { View } from 'react-native';",
          'export const MaybeView = ({ shown }: { shown?: boolean }) =>',
          '  shown ? <View testID="maybe" /> : null;',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'MaybeView')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    try {
      buildAngularPort(port.outDir, ['index.ts'], aotDir);
      const { MaybeView } = (await import(
        /* @vite-ignore */ pathToFileURL(join(aotDir, 'index.js')).href
      )) as { MaybeView: new () => Record<string, unknown> };

      const fabric = installRecordingFabric();
      const live = createLiveTree(fabric);
      fabric.reset();
      const shown = signal(false);

      @Component({
        selector: 'MaybeViewHost',
        standalone: true,
        imports: [MaybeView],
        template: '<MaybeView [shown]="shown()"></MaybeView>',
      })
      class MaybeViewHost {
        shown = shown;
      }

      const testIds = () =>
        live
          .findAllLive(
            live.appRoot(),
            node => typeof node.props.testID === 'string',
          )
          .map(node => node.props.testID);

      mount(ROOT_TAG, MaybeViewHost);
      await tick();
      await tick();
      expect(testIds()).toEqual([]);

      shown.set(true);
      await tick();
      await tick();
      expect(testIds()).toEqual(['maybe']);

      shown.set(false);
      await tick();
      await tick();
      expect(testIds()).toEqual([]);
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });

  it('still refuses a conditional root when a branch is an unsupported non-JSX expression', () => {
    const port = portSource(
      'angular-conditional-root-literal',
      {
        'index.tsx': [
          "import { View } from 'react-native';",
          'export const MaybeNumber = ({ shown }: { shown?: boolean }) =>',
          '  shown ? <View /> : 123;',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'MaybeNumber')).toBe(
      'component renders no single element',
    );
  });

  it('evaluates a conditional root predicate once per change and keeps projected children across swaps', async () => {
    const port = portSource(
      'angular-conditional-root-single-eval',
      {
        'index.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          'type SwitchProps = { mode: number; check: (mode: number) => boolean; children?: React.ReactNode };',
          'export const BranchA = ({ children }: { children?: React.ReactNode }) => (',
          '  <View testID="branch-a">{children}</View>',
          ');',
          'export const BranchB = ({ children }: { children?: React.ReactNode }) => (',
          '  <View testID="branch-b">{children}</View>',
          ');',
          'export const SingleEvalSwitch = ({ mode, check, children }: SwitchProps) => {',
          '  return check(mode) ? (',
          '    <BranchA>{children}</BranchA>',
          '  ) : (',
          '    <BranchB>{children}</BranchB>',
          '  );',
          '};',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'SingleEvalSwitch')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    try {
      buildAngularPort(port.outDir, ['index.ts'], aotDir);
      const { SingleEvalSwitch } = (await import(
        /* @vite-ignore */ pathToFileURL(join(aotDir, 'index.js')).href
      )) as { SingleEvalSwitch: new () => Record<string, unknown> };

      const fabric = installRecordingFabric();
      fabric.reset();

      const mode = signal(0);
      let calls = 0;
      const check = (value: number) => {
        calls++;
        // Flip every call so duplicate evaluation would mount both or neither branch
        return value > 0 ? calls % 2 === 1 : false;
      };

      @Component({
        selector: 'SingleEvalHost',
        standalone: true,
        imports: [SingleEvalSwitch],
        template:
          '<SingleEvalSwitch [mode]="mode()" [check]="check"><view testID="projected-child"></view></SingleEvalSwitch>',
      })
      class SingleEvalHost {
        mode = mode;
        check = check;
      }

      const live = createLiveTree(fabric);
      const idsMatching = (prefix: string) =>
        live
          .findAllLive(
            live.appRoot(),
            node =>
              typeof node.props.testID === 'string' &&
              node.props.testID.startsWith(prefix),
          )
          .map(node => node.props.testID);

      mount(ROOT_TAG, SingleEvalHost);
      await tick();
      await tick();
      expect(calls).toBe(1);
      expect(idsMatching('branch-')).toEqual(['branch-b']);
      expect(idsMatching('projected-')).toEqual(['projected-child']);

      mode.set(1);
      await tick();
      await tick();
      expect(calls).toBe(2);
      expect(idsMatching('branch-')).toEqual(['branch-b']);
      expect(idsMatching('projected-')).toEqual(['projected-child']);

      mode.set(2);
      await tick();
      await tick();
      expect(calls).toBe(3);
      expect(idsMatching('branch-')).toEqual(['branch-a']);
      expect(idsMatching('projected-')).toEqual(['projected-child']);
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });
});
