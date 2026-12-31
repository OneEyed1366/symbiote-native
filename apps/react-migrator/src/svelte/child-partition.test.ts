// Dedicated Svelte lowering and runtime tests for `KeyboardToolbar` child partitions
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/svelte';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import type { Component } from 'svelte';
import { flushSync } from 'svelte';
import { describe, expect, it } from 'vitest';
import { parse } from '@babel/parser';
import traverse from '@babel/traverse';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { lowerSvelteChildPartitions } from '../port/svelte/child-partition';
import { svelteReactivity } from '../port/svelte/reactivity';
import type { IHookRules } from '../port/vue-sfc/hooks';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const toolbarFiles = {
  'parts.tsx': `
    import React, { type ReactNode } from 'react';
    import { View } from 'react-native';
    export const Background = ({ children }: { children?: ReactNode }) => <View testID="slot-bg">{children}</View>;
    export const Prev = ({ label }: { label?: string }) => <View testID={label ?? 'slot-prev'} />;
    export const Next = ({ label }: { label?: string }) => <View testID={label ?? 'slot-next'} />;
    export const Content = ({ children }: { children?: ReactNode }) => <View testID="content-wrap">{children}</View>;
    export const Done = ({ text }: { text?: string }) => <View testID={text ?? 'slot-done'} />;
  `,
  'index.tsx': `
    import React, { type ReactNode } from 'react';
    import { View } from 'react-native';
    import { Background, Content, Done, Next, Prev } from './parts';
    export function KeyboardToolbar({
      children,
      blur = null,
      showArrows = true,
      doneText = 'Done',
    }: {
      children?: ReactNode;
      blur?: ReactNode;
      showArrows?: boolean;
      doneText?: string;
    }) {
      let backgroundElement: ReactNode = null;
      let arrowsElement: ReactNode = null;
      let contentContainer: ReactNode = null;
      let doneElement: ReactNode = null;

      if (children) {
        let prevChild: ReactNode = null;
        let nextChild: ReactNode = null;
        let contentChild: ReactNode = null;
        let doneChild: ReactNode = null;
        let backgroundChild: ReactNode = null;

        React.Children.forEach(children, child => {
          if (!React.isValidElement(child)) {
            return;
          }
          const type = child.type;
          if (type === Background) {
            backgroundChild = child;
          } else if (type === Content) {
            contentChild = child;
          } else if (type === Prev) {
            prevChild = child;
          } else if (type === Next) {
            nextChild = child;
          } else if (type === Done) {
            doneChild = child;
          }
        });

        backgroundElement = backgroundChild;
        doneElement = doneChild;
        arrowsElement =
          prevChild || nextChild ? (
            <View testID="arrows">
              {prevChild}
              {nextChild}
            </View>
          ) : null;
        contentContainer = contentChild ?? <Content>{contentChild}</Content>;
      } else {
        backgroundElement = blur;
        arrowsElement = showArrows ? (
          <View testID="arrows">
            <Prev label="default-prev" />
            <Next label="default-next" />
          </View>
        ) : null;
        contentContainer = <Content />;
        doneElement = doneText ? <Done text={doneText} /> : null;
      }

      return (
        <View testID="toolbar">
          {backgroundElement}
          {arrowsElement}
          {contentContainer}
          {doneElement}
        </View>
      );
    }
  `,
};

const host = installRecordingFabric();
const live = createLiveTree(host);
const root = 91_201;

describe('KeyboardToolbar child partition in svelte', () => {
  it('ports and typechecks cleanly without accessing .type on snippets', () => {
    const port = portSource(
      'svelte-kb-toolbar-partition',
      toolbarFiles,
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'KeyboardToolbar')).toBe('ported');
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it.each([
    ['external', 'backgroundChild = child;', 'doneText = String(child.key);'],
    [
      'effect',
      'doneElement = doneChild;',
      'notify(); doneElement = doneChild;',
    ],
    ['later', 'return (', 'if (doneText) backgroundElement = null; return ('],
  ])(
    'refuses %s writes or effects outside the child partition',
    (name, before, after) => {
      const port = portSource(
        `svelte-kb-toolbar-refusal-${name}`,
        {
          ...toolbarFiles,
          'index.tsx': toolbarFiles['index.tsx'].replace(before, after),
        },
        PORT_TARGET.svelte,
      );
      expect(statusOf(port, 'KeyboardToolbar')).toContain(
        'backgroundElement is assigned in the body',
      );
    },
  );

  it('switches dynamically between default controls, real Svelte snippets, empty snippets, and back', async () => {
    const port = portSource(
      'svelte-kb-toolbar-runtime',
      toolbarFiles,
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'KeyboardToolbar')).toBe('ported');

    const harnessPath = join(port.outDir, 'PartitionHarness.svelte');
    writeFileSync(
      harnessPath,
      `<script lang="ts">
        import KeyboardToolbar from './KeyboardToolbar.svelte';
        import { Background, Done } from './parts';
        let { controls }: {
          controls: {
            setMode: (next: 'default' | 'slotted' | 'empty') => void;
            setShowArrows: (next: boolean) => void;
          };
        } = $props();
        let mode = $state<'default' | 'slotted' | 'empty'>('default');
        let showArrows = $state(true);
        controls.setMode = (next) => { mode = next; };
        controls.setShowArrows = (next) => { showArrows = next; };
      </script>
      {#if mode === 'slotted'}
        <KeyboardToolbar showArrows={showArrows} doneText="Finish">
          <Background><view testID="custom-bg" /></Background>
          <Done text="Close" />
        </KeyboardToolbar>
      {:else if mode === 'empty'}
        <KeyboardToolbar showArrows={showArrows} doneText="Finish">
          {#snippet children()}{/snippet}
        </KeyboardToolbar>
      {:else}
        <KeyboardToolbar showArrows={showArrows} doneText="Finish" />
      {/if}
      `,
    );

    const controls: {
      setMode: (next: 'default' | 'slotted' | 'empty') => void;
      setShowArrows: (next: boolean) => void;
    } = {
      setMode: () => {},
      setShowArrows: () => {},
    };
    const {
      default: Harness,
    }: { default: Component<{ controls: typeof controls }> } = await import(
      /* @vite-ignore */ harnessPath
    );
    const has = (id: string) =>
      live.findAllLive(live.appRoot(), node => node.props.testID === id)[0];

    try {
      mount(root, Harness, { controls });
      flushSync();
      expect(has('default-prev')).toBeDefined();
      expect(has('default-next')).toBeDefined();
      expect(has('Finish')).toBeDefined();
      expect(has('slot-bg')).toBeUndefined();

      controls.setShowArrows(false);
      flushSync();
      expect(has('default-prev')).toBeUndefined();
      expect(has('Finish')).toBeDefined();

      controls.setMode('slotted');
      flushSync();
      expect(has('slot-bg')).toBeDefined();
      expect(has('custom-bg')).toBeDefined();
      expect(has('Close')).toBeDefined();
      expect(has('Finish')).toBeUndefined();

      controls.setMode('empty');
      flushSync();
      expect(has('slot-bg')).toBeUndefined();
      expect(has('custom-bg')).toBeUndefined();
      expect(has('Close')).toBeUndefined();
      expect(has('Finish')).toBeUndefined();

      controls.setMode('default');
      controls.setShowArrows(true);
      flushSync();
      expect(has('default-prev')).toBeDefined();
      expect(has('Finish')).toBeDefined();
      expect(has('slot-bg')).toBeUndefined();
    } finally {
      unmount(root);
      host.reset();
    }
  });

  it.each([
    ['spread', 'Children.forEach(...args);'],
    [
      'spread-source',
      'Children.forEach(...children, (child) => { if (!isValidElement(child)) return; });',
    ],
    [
      'non-arrow',
      'Children.forEach(children, function (child) { if (!isValidElement(child)) return; });',
    ],
  ])('leaves %s Children.forEach arguments untouched', (_name, call) => {
    const ast = parse(
      `function Comp(children, args) {
        const _partition = useMemo(() => {
          let bg = null;
          ${call}
          return { bg };
        });
        return children ? _partition.bg : null;
      }`,
      { sourceType: 'module', plugins: ['typescript', 'jsx'] },
    );
    const rules: IHookRules = {
      react: new Map(),
      vueApis: new Set(),
      runtime: new Set(),
      reactivity: svelteReactivity(),
    };
    let lowered = false;
    traverse(ast, {
      BlockStatement(path) {
        if (path.parentPath.isFunctionDeclaration()) {
          lowered = lowerSvelteChildPartitions(path, rules);
        }
      },
    });
    expect(lowered).toBe(false);
  });
});
