// Template targets lower `KeyboardToolbar` child partitions without JSX IIFEs
import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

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
const root = 90_991;

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'KeyboardToolbar child partition in %s',
  target => {
    it('ports and typechecks cleanly', () => {
      const port = portSource(
        `kb-toolbar-partition/${target}`,
        toolbarFiles,
        target,
      );
      expect(statusOf(port, 'KeyboardToolbar')).toBe('ported');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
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
          `kb-toolbar-refusal-${name}/${target}`,
          {
            ...toolbarFiles,
            'index.tsx': toolbarFiles['index.tsx'].replace(before, after),
          },
          target,
        );
        expect(statusOf(port, 'KeyboardToolbar')).toContain(
          'backgroundElement is assigned in the body',
        );
      },
    );
  },
);

it('switches dynamically between default controls and slotted compound children in vue-sfc', async () => {
  const port = portSource(
    `kb-toolbar-runtime/${PORT_TARGET.vueSfc}`,
    toolbarFiles,
    PORT_TARGET.vueSfc,
  );
  expect(statusOf(port, 'KeyboardToolbar')).toBe('ported');
  const { KeyboardToolbar }: { KeyboardToolbar: Component } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const { Background, Done } = await import(
    /* @vite-ignore */ join(port.outDir, 'parts.ts')
  );
  const mode = ref<'default' | 'slotted'>('default');
  const showArrows = ref(true);
  const has = (id: string) =>
    live.findAllLive(live.appRoot(), node => node.props.testID === id)[0];
  try {
    mount(
      root,
      defineComponent({
        render: () =>
          h(
            KeyboardToolbar,
            { showArrows: showArrows.value, doneText: 'Finish' },
            mode.value === 'slotted'
              ? {
                  default: () => [
                    h(Background, () => h('view', { testID: 'custom-bg' })),
                    h(Done, { text: 'Close' }),
                  ],
                }
              : {},
          ),
      }),
    );
    await nextTick();
    expect(has('default-prev')).toBeDefined();
    expect(has('default-next')).toBeDefined();
    expect(has('Finish')).toBeDefined();
    expect(has('slot-bg')).toBeUndefined();

    showArrows.value = false;
    await nextTick();
    expect(has('default-prev')).toBeUndefined();
    expect(has('Finish')).toBeDefined();

    mode.value = 'slotted';
    await nextTick();
    expect(has('slot-bg')).toBeDefined();
    expect(has('custom-bg')).toBeDefined();
    expect(has('Close')).toBeDefined();
    expect(has('Finish')).toBeUndefined();

    mode.value = 'default';
    showArrows.value = true;
    await nextTick();
    expect(has('default-prev')).toBeDefined();
    expect(has('Finish')).toBeDefined();
    expect(has('slot-bg')).toBeUndefined();
  } finally {
    unmount(root);
    host.reset();
  }
});
