import '@angular/compiler';
import '../../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  SYMBIOTE_ELEMENTS,
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

const toolbarFiles: Record<string, string> = {
  'parts.tsx': `
    import React, { type ReactNode } from 'react';
    import { View } from 'react-native';
    export const Background = ({ children }: { children?: ReactNode }) => (
      <View testID="slot-bg">{children}</View>
    );
    export const Prev = ({ label }: { label?: string }) => (
      <View testID={label ?? 'slot-prev'} />
    );
    export const Next = ({ label }: { label?: string }) => (
      <View testID={label ?? 'slot-next'} />
    );
    export const Content = ({ children }: { children?: ReactNode }) => (
      <View testID="content-wrap">{children}</View>
    );
    export const Done = ({ text }: { text?: string }) => (
      <View testID={text ?? 'slot-done'} />
    );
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

describe('angular KeyboardToolbar child partition', () => {
  it('ports, builds strict AOT, renders default fallback controls, and updates reactively', async () => {
    const port = portSource(
      'angular-kb-toolbar-default',
      toolbarFiles,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'KeyboardToolbar')).toBe('ported');

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts', 'parts.ts'], aotDir);
    const { KeyboardToolbar } = (await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    )) as { KeyboardToolbar: Parameters<typeof registerComposedComponent>[1] };

    const showArrows = signal(true);
    const doneText = signal('Finish');

    @Component({
      selector: 'toolbar-default-host',
      standalone: true,
      imports: [KeyboardToolbar as never, SYMBIOTE_ELEMENTS],
      template: `<KeyboardToolbar
        [showArrows]="showArrows()"
        [doneText]="doneText()"
      />`,
    })
    class Host {
      readonly showArrows = showArrows;
      readonly doneText = doneText;
    }
    registerComposedComponent('toolbar-default-host');

    const live = createLiveTree(installRecordingFabric());
    const root = 91_401;
    const ids = () =>
      live
        .findAllLive(
          live.appRoot(),
          node => typeof node.props.testID === 'string',
        )
        .map(node => node.props.testID);

    mount(root, Host);
    try {
      await tick();
      expect(ids()).toContain('toolbar');
      expect(ids()).toContain('arrows');
      expect(ids()).toContain('default-prev');
      expect(ids()).toContain('default-next');
      expect(ids()).toContain('content-wrap');
      expect(ids()).toContain('Finish');

      showArrows.set(false);
      doneText.set('Close');
      await tick();
      expect(ids()).not.toContain('arrows');
      expect(ids()).not.toContain('default-prev');
      expect(ids()).not.toContain('default-next');
      expect(ids()).toContain('content-wrap');
      expect(ids()).toContain('Close');
      expect(ids()).not.toContain('Finish');

      doneText.set('');
      await tick();
      expect(ids()).not.toContain('Close');
      expect(ids()).toContain('content-wrap');
    } finally {
      unmount(root);
    }
  });

  it('switches between default controls and projected children in angular', async () => {
    const port = portSource(
      'angular-kb-toolbar-projected',
      toolbarFiles,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'KeyboardToolbar')).toBe('ported');

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts', 'parts.ts'], aotDir);
    const { KeyboardToolbar } = (await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    )) as { KeyboardToolbar: Parameters<typeof registerComposedComponent>[1] };
    const { Background, Done } = (await import(
      /* @vite-ignore */ `${aotDir}/parts.js`
    )) as {
      Background: Parameters<typeof registerComposedComponent>[1];
      Done: Parameters<typeof registerComposedComponent>[1];
    };

    const mode = signal<'default' | 'slotted'>('default');
    @Component({
      selector: 'toolbar-projected-host',
      standalone: true,
      imports: [
        KeyboardToolbar as never,
        Background as never,
        Done as never,
        SYMBIOTE_ELEMENTS,
      ],
      template: `@if (mode() === 'slotted') {
          <KeyboardToolbar [showArrows]="true" doneText="Finish"
            ><Background><view testID="custom-bg" /></Background
            ><Done text="CustomDone"
          /></KeyboardToolbar>
        } @else {
          <KeyboardToolbar [showArrows]="true" doneText="Finish" />
        }`,
    })
    class Host {
      readonly mode = mode;
    }
    registerComposedComponent('toolbar-projected-host');
    const live = createLiveTree(installRecordingFabric());
    const ids = () =>
      live
        .findAllLive(live.appRoot(), n => typeof n.props.testID === 'string')
        .map(n => n.props.testID);
    const root = 91_402;
    mount(root, Host);
    try {
      await tick();
      expect(ids()).toContain('default-prev');
      expect(ids()).toContain('Finish');
      expect(ids()).not.toContain('custom-bg');

      mode.set('slotted');
      await tick();
      expect(ids()).toContain('slot-bg');
      expect(ids()).toContain('custom-bg');
      expect(ids()).toContain('CustomDone');
      expect(ids()).not.toContain('default-prev');
      expect(ids()).not.toContain('Finish');

      mode.set('default');
      await tick();
      expect(ids()).toContain('default-prev');
      expect(ids()).toContain('Finish');
      expect(ids()).not.toContain('custom-bg');
    } finally {
      unmount(root);
    }
  });

  it('avoids colliding a public content input with the ContentChild TemplateRef member', async () => {
    const port = portSource(
      'angular-kb-toolbar-content-input',
      {
        ...toolbarFiles,
        'index.tsx': toolbarFiles['index.tsx']
          .replace(
            "import React, { type ReactNode } from 'react';",
            "import React, { createContext, type ReactNode } from 'react';\n    const ToolbarCtx = createContext<{ ready: boolean }>({ ready: true });",
          )
          .replace('blur = null,', 'blur = null,\n      content = null,')
          .replace(
            'blur?: ReactNode;',
            'blur?: ReactNode;\n      content?: ReactNode;',
          )
          .replace(
            'contentContainer = <Content />;',
            'contentContainer = <Content>{content}</Content>;',
          )
          .replace(
            '      return (\n        <View testID="toolbar">',
            '      return (\n        <ToolbarCtx.Provider value={{ ready: true }}>\n        <View testID="toolbar">',
          )
          .replace(
            '        </View>\n      );',
            '        </View>\n        </ToolbarCtx.Provider>\n      );',
          ),
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'KeyboardToolbar')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts', 'parts.ts'], aotDir);
    const { KeyboardToolbar } = (await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    )) as { KeyboardToolbar: Parameters<typeof registerComposedComponent>[1] };

    @Component({
      selector: 'toolbar-content-input-host',
      standalone: true,
      imports: [KeyboardToolbar as never, SYMBIOTE_ELEMENTS],
      template: `<KeyboardToolbar
        [showArrows]="true"
        doneText="Finish"
        [content]="null"
      />`,
    })
    class Host {}
    registerComposedComponent('toolbar-content-input-host');

    const live = createLiveTree(installRecordingFabric());
    const root = 91_403;
    mount(root, Host);
    try {
      await tick();
      const ids = live
        .findAllLive(live.appRoot(), n => typeof n.props.testID === 'string')
        .map(n => n.props.testID);
      expect(ids).toContain('toolbar');
      expect(ids).toContain('content-wrap');
    } finally {
      unmount(root);
    }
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
        `angular-kb-toolbar-refusal-${name}`,
        {
          ...toolbarFiles,
          'index.tsx': toolbarFiles['index.tsx'].replace(before, after),
        },
        PORT_TARGET.angular,
      );
      expect(statusOf(port, 'KeyboardToolbar')).toContain(
        'backgroundElement is assigned in the body',
      );
    },
  );
});
