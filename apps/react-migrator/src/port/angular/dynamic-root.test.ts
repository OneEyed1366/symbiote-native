import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

const toolbarButtonFiles: Record<string, string> = {
  'parts.tsx': `
    import React, { type ReactNode } from 'react';
    import { View } from 'react-native';

    export const DefaultButton = ({
      testID,
      accessibilityLabel,
      children,
    }: {
      testID?: string;
      accessibilityLabel?: string;
      children?: ReactNode;
    }) => (
      <View testID={\`default-btn:\${testID ?? ''}\`} accessibilityLabel={accessibilityLabel}>
        {children}
      </View>
    );

    export const CustomButton = ({
      testID,
      accessibilityLabel,
      children,
    }: {
      testID?: string;
      accessibilityLabel?: string;
      children?: ReactNode;
    }) => (
      <View testID={\`custom-btn:\${testID ?? ''}\`} accessibilityLabel={accessibilityLabel}>
        {children}
      </View>
    );

    export const DefaultIcon = ({ type }: { type?: string }) => (
      <View testID={\`default-icon:\${type ?? ''}\`} />
    );
  `,
  'next.tsx': `
    import React, { type ReactNode } from 'react';
    import { DefaultButton, DefaultIcon } from './parts';

    export type ButtonSubProps = {
      children?: ReactNode;
      button?: typeof DefaultButton;
      icon?: typeof DefaultIcon;
    };

    export const Next = ({
      children,
      button: ButtonContainer = DefaultButton,
      icon: IconContainer = DefaultIcon,
    }: ButtonSubProps) => (
      <ButtonContainer
        testID="toolbar-next"
        accessibilityLabel="Next"
      >
        {children ?? <IconContainer type="next" />}
      </ButtonContainer>
    );
  `,
  'done.tsx': `
    import React, { type ReactNode } from 'react';
    import { Text } from 'react-native';
    import { DefaultButton } from './parts';

    export const Done = ({
      children,
      text,
      button: ButtonContainer = DefaultButton,
    }: {
      children?: ReactNode;
      text?: string;
      button?: typeof DefaultButton;
    }) => (
      <ButtonContainer
        testID="toolbar-done"
        accessibilityLabel="Done"
      >
        <Text testID="done-label">{children ?? text ?? 'Done'}</Text>
      </ButtonContainer>
    );
  `,
  'index.ts': `
    export { DefaultButton, CustomButton, DefaultIcon } from './parts';
    export { Next } from './next';
    export { Done } from './done';
  `,
};

describe('Angular dynamic root prop component (ButtonContainer)', () => {
  it('lowers root prop component defaults through NgComponentOutlet, passes strict AOT, swaps live with slots and cleans up', async () => {
    const port = portSource(
      'angular-dynamic-root-button',
      toolbarButtonFiles,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Next')).toBe('ported');
    expect(statusOf(port, 'Done')).toBe('ported');

    const nextCode = readFileSync(join(port.outDir, 'next.ts'), 'utf8');
    const doneCode = readFileSync(join(port.outDir, 'done.ts'), 'utf8');
    expect(nextCode).not.toMatch(/imports:\s*\[[^\]]*ButtonContainer/);
    expect(doneCode).not.toMatch(/imports:\s*\[[^\]]*ButtonContainer/);
    expect(nextCode).toContain('NgComponentOutlet');
    expect(doneCode).toContain('NgComponentOutlet');

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { Next, Done, CustomButton } = await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    );

    const chosenButton = signal<typeof CustomButton | undefined>(undefined);
    const customLabel = signal<string | undefined>(undefined);
    @Component({
      selector: 'dynamic-root-button-host',
      standalone: true,
      imports: [Next, Done, SYMBIOTE_ELEMENTS],
      template:
        '<Next [button]="chosenButton()" />' +
        '<Done [button]="chosenButton()" [text]="customLabel()" />',
    })
    class Host {
      readonly chosenButton = chosenButton;
      readonly customLabel = customLabel;
    }
    registerComposedComponent('dynamic-root-button-host');

    const live = createLiveTree(installRecordingFabric());
    const root = 90_971;
    mount(root, Host);
    try {
      await tick();
      const readIds = () =>
        live
          .findAllLive(
            live.appRoot(),
            node => typeof node.props.testID === 'string',
          )
          .map(node => node.props.testID);

      expect(readIds()).toContain('default-btn:toolbar-next');
      expect(readIds()).toContain('default-icon:next');
      expect(readIds()).toContain('default-btn:toolbar-done');
      expect(readIds()).toContain('done-label');

      const nextNode = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'default-btn:toolbar-next',
      )[0];
      expect(nextNode.props.accessibilityLabel).toBe('Next');

      chosenButton.set(CustomButton);
      await tick();
      expect(readIds()).toContain('custom-btn:toolbar-next');
      expect(readIds()).not.toContain('default-btn:toolbar-next');
      expect(readIds()).toContain('custom-btn:toolbar-done');
      expect(readIds()).not.toContain('default-btn:toolbar-done');
      expect(readIds()).toContain('default-icon:next');
      expect(readIds()).toContain('done-label');

      const customDone = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'custom-btn:toolbar-done',
      )[0];
      expect(customDone.props.accessibilityLabel).toBe('Done');

      chosenButton.set(undefined);
      await tick();
      expect(readIds()).toContain('default-btn:toolbar-next');
      expect(readIds()).toContain('default-btn:toolbar-done');
    } finally {
      unmount(root);
    }
  });

  it('types dynamic NgComponentOutlet as Type<unknown> so union Platform.select component classes pass strict AOT and consumer overrides work', async () => {
    const unionFiles: Record<string, string> = {
      'Button.tsx': `
        import React, { type ReactNode } from 'react';
        import { Platform, View } from 'react-native';

        const ButtonIOS = ({ testID, children }: { testID?: string; children?: ReactNode }) => (
          <View testID={\`ios:\${testID ?? ''}\`}>{children}</View>
        );
        const ButtonAndroid = ({ testID, children }: { testID?: string; children?: ReactNode }) => (
          <View testID={\`android:\${testID ?? ''}\`}>
            <View testID="android-inner">{children}</View>
          </View>
        );
        export default Platform.select({
          android: ButtonAndroid,
          default: ButtonIOS,
        });
      `,
      'Custom.tsx': `
        import React, { type ReactNode } from 'react';
        import { View } from 'react-native';
        export const CustomButton = ({ testID, children }: { testID?: string; children?: ReactNode }) => (
          <View testID={\`override:\${testID ?? ''}\`}>{children}</View>
        );
      `,
      'Next.tsx': `
        import React, { type ReactNode } from 'react';
        import Button from './Button';
        export const Next = ({
          children,
          button: ButtonContainer = Button,
        }: {
          children?: ReactNode;
          button?: typeof Button;
        }) => <ButtonContainer testID="next">{children}</ButtonContainer>;
      `,
      'index.ts': `
        export { default as Button } from './Button';
        export { CustomButton } from './Custom';
        export { Next } from './Next';
      `,
    };
    const port = portSource(
      'angular-dynamic-union-outlet',
      unionFiles,
      PORT_TARGET.angular,
    );
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { Next, CustomButton } = await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    );

    const chosen = signal<typeof CustomButton | undefined>(undefined);
    @Component({
      selector: 'dynamic-union-outlet-host',
      standalone: true,
      imports: [Next, SYMBIOTE_ELEMENTS],
      template: '<Next [button]="chosen()"><view testID="slot" /></Next>',
    })
    class Host {
      readonly chosen = chosen;
    }
    registerComposedComponent('dynamic-union-outlet-host');
    const live = createLiveTree(installRecordingFabric());
    const root = 90_972;
    mount(root, Host);
    try {
      await tick();
      const ids = () =>
        live
          .findAllLive(
            live.appRoot(),
            node => typeof node.props.testID === 'string',
          )
          .map(node => node.props.testID);
      expect(ids().some(id => id === 'ios:next' || id === 'android:next')).toBe(
        true,
      );
      expect(ids()).toContain('slot');

      chosen.set(CustomButton);
      await tick();
      expect(ids()).toContain('override:next');
      expect(ids()).toContain('slot');
    } finally {
      unmount(root);
    }
  });

  it('lowers conditional View / TouchableOpacity tags to static host branches without NgComponentOutlet under strict AOT', async () => {
    const conditionalFiles: Record<string, string> = {
      'Button.tsx': `
        import React, { type ReactNode } from 'react';
        import { TouchableOpacity, View } from 'react-native';

        export const ButtonIOS = ({
          disabled,
          testID,
          children,
        }: {
          disabled?: boolean;
          testID?: string;
          children?: ReactNode;
        }) => {
          const Container = disabled ? View : TouchableOpacity;
          return <Container testID={testID}>{children}</Container>;
        };
      `,
      'index.ts': `export { ButtonIOS } from './Button';`,
    };
    const port = portSource(
      'angular-conditional-view-touchable',
      conditionalFiles,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'ButtonIOS')).toBe('ported');
    const emitted = readFileSync(join(port.outDir, 'Button.ts'), 'utf8');
    expect(emitted).not.toContain('NgComponentOutlet');

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { ButtonIOS } = await import(/* @vite-ignore */ `${aotDir}/index.js`);

    const disabled = signal(false);
    @Component({
      selector: 'conditional-view-touchable-host',
      standalone: true,
      imports: [ButtonIOS, SYMBIOTE_ELEMENTS],
      template:
        '<ButtonIOS [disabled]="disabled()" testID="btn"><view testID="inner" /></ButtonIOS>',
    })
    class Host {
      readonly disabled = disabled;
    }
    registerComposedComponent('conditional-view-touchable-host');
    const live = createLiveTree(installRecordingFabric());
    const root = 90_973;
    mount(root, Host);
    try {
      await tick();
      const ids = () =>
        live
          .findAllLive(
            live.appRoot(),
            node => typeof node.props.testID === 'string',
          )
          .map(node => node.props.testID);
      expect(ids()).toContain('btn');
      expect(ids()).toContain('inner');

      disabled.set(true);
      await tick();
      expect(ids()).toContain('btn');
      expect(ids()).toContain('inner');
    } finally {
      unmount(root);
    }
  });

  it('rewrites ambient global React.FC casts on re-exported RN primitives so Animated.View / native-binding conditionals pass strict AOT', async () => {
    const extenderFiles: Record<string, string> = {
      'bindings.ts': `
        import { View, type ViewProps } from 'react-native';
        export const KeyboardBackgroundView =
          View as unknown as React.FC<ViewProps>;
      `,
      'KeyboardExtender.tsx': `
        import React, { type ReactNode } from 'react';
        import { Animated, View } from 'react-native';
        import { KeyboardBackgroundView } from './bindings';

        const AnimatedKeyboardBackgroundView = Animated.createAnimatedComponent(
          KeyboardBackgroundView,
        );

        export const KeyboardExtender = ({
          transparent = false,
          children,
        }: {
          transparent?: boolean;
          children?: ReactNode;
        }) => {
          const Container = transparent
            ? Animated.View
            : AnimatedKeyboardBackgroundView;
          return (
            <View testID="extender-root">
              <Container style={{ opacity: transparent ? 0.5 : 1 }}>
                {children}
              </Container>
            </View>
          );
        };
      `,
      'index.ts': `
        export { KeyboardBackgroundView } from './bindings';
        export { KeyboardExtender } from './KeyboardExtender';
      `,
    };
    const port = portSource(
      'angular-keyboard-extender-fc-cast',
      extenderFiles,
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'KeyboardExtender')).toBe('ported');
    const bindings = readFileSync(join(port.outDir, 'bindings.ts'), 'utf8');
    expect(bindings).not.toContain('React.FC');

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['index.ts'], aotDir);
    const { KeyboardExtender } = await import(
      /* @vite-ignore */ `${aotDir}/index.js`
    );

    const transparent = signal(false);
    @Component({
      selector: 'keyboard-extender-fc-host',
      standalone: true,
      imports: [KeyboardExtender, SYMBIOTE_ELEMENTS],
      template:
        '<KeyboardExtender [transparent]="transparent()"><view testID="extender-child" /></KeyboardExtender>',
    })
    class Host {
      readonly transparent = transparent;
    }
    registerComposedComponent('keyboard-extender-fc-host');
    const live = createLiveTree(installRecordingFabric());
    const root = 90_974;
    mount(root, Host);
    try {
      await tick();
      const ids = () =>
        live
          .findAllLive(
            live.appRoot(),
            node => typeof node.props.testID === 'string',
          )
          .map(node => node.props.testID);
      expect(ids()).toContain('extender-root');
      expect(ids()).toContain('extender-child');

      transparent.set(true);
      await tick();
      expect(ids()).toContain('extender-root');
      expect(ids()).toContain('extender-child');
    } finally {
      unmount(root);
    }
  });

  it('cleans up dynamic component refs in ngOnDestroy instead of an unread Cleanup field', () => {
    const port = portSource(
      'angular-dynamic-ref-cleanup',
      {
        'index.ts': "export { Wrapper } from './Wrapper';",
        'Wrapper.tsx': `
          import React, { forwardRef } from 'react';
          import { View } from 'react-native';

          export const Wrapper = forwardRef<View, {
            ScrollViewComponent: React.ComponentType<any>;
            children?: React.ReactNode;
          }>(({ ScrollViewComponent, children }, ref) => (
            <View>
              <ScrollViewComponent ref={ref}>{children}</ScrollViewComponent>
            </View>
          ));
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Wrapper')).toBe('ported');
    const code = readFileSync(join(port.outDir, 'Wrapper.ts'), 'utf8');
    expect(code).not.toContain('drawn0Cleanup');
    expect(code).toMatch(
      /ngOnDestroy\(\): void \{[\s\S]*this\.handOver\(this\.scope\.drawn0Ref\(\), null\);/,
    );
  });
});
