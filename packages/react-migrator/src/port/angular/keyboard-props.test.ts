import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Component, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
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
import { parseFile } from '../../source-graph';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';
import { inputsOf } from './prop-names';
import { babelTypes as t } from '../../source-graph';

const KC_ROOT = fileURLToPath(
  new URL(
    '../../../node_modules/react-native-keyboard-controller',
    import.meta.url,
  ),
);

const readSource = (file: string) => parseFile(file);

const COMPOUND_TOOLBAR_FILES: Record<string, string> = {
  'index.ts': `
    export { default as CompoundToolbar } from './toolbar';
    export type { CompoundToolbarProps } from './types';
  `,
  'types.ts': `
    import type { ViewProps } from 'react-native';
    export type CompoundToolbarProps = Omit<ViewProps, 'children'> & {
      doneText?: string;
      enabled?: boolean;
    };
  `,
  'badge.tsx': `
    import React from 'react';
    import { Text } from 'react-native';
    export function Badge({ label }: { label?: string }) {
      return <Text>{label}</Text>;
    }
  `,
  'toolbar.tsx': `
    import React from 'react';
    import { Text, View } from 'react-native';
    import { Badge } from './badge';
    import type { CompoundToolbarProps } from './types';

    const CompoundToolbar: React.FC<CompoundToolbarProps> & {
      Badge: typeof Badge;
    } = (props) => {
      const { doneText = 'Done', enabled = true, testID } = props;
      const label = enabled ? doneText : 'Disabled';
      return (
        <View testID={testID}>
          <Text testID="toolbar-label">{label}</Text>
        </View>
      );
    };
    CompoundToolbar.Badge = Badge;
    export default CompoundToolbar;
  `,
};

const SELF_IMPORT_SCROLL_FILES: Record<string, string> = {
  'package.json': JSON.stringify({
    name: 'sample-scroll-pkg',
    source: 'src/index.ts',
  }),
  'src/index.ts': `
    export type { SampleScrollProps } from './types';
    export { SampleScroll } from './scroll';
  `,
  'src/types.ts': `
    import type { ScrollViewProps } from 'react-native';
    export type SampleScrollProps = {
      bottomOffset?: number;
      enabled?: boolean;
    } & ScrollViewProps;
  `,
  'src/scroll.tsx': `
    import React from 'react';
    import { ScrollView } from 'react-native';
    import type { SampleScrollProps } from 'sample-scroll-pkg';
    export function SampleScroll({ bottomOffset = 0, enabled = true, testID }: SampleScrollProps) {
      return <ScrollView testID={testID} scrollEnabled={enabled} contentOffset={{ x: 0, y: bottomOffset }} />;
    }
  `,
};

const UNKNOWN_PACKAGE_PROPS = `
  import React from 'react';
  import { View } from 'react-native';
  import type { ExternalProps } from 'some-uninstalled-pkg';
  export function ExternalComp(props: ExternalProps) {
    return <View testID={props.testID} />;
  }
`;

const DOUBLE_FC_INTERSECTION = `
  import React from 'react';
  import { View } from 'react-native';
  type A = { a?: string };
  type B = { b?: number };
  export const DoubleFc: React.FC<A> & React.FC<B> = (props) => <View />;
`;

const NON_FC_INTERSECTION = `
  import React from 'react';
  import { View } from 'react-native';
  export const NotFc: { a?: string } & { b?: number } = (props) => <View />;
`;

const tick = (): Promise<void> => new Promise(done => setTimeout(done, 0));

describe('angular KeyboardAwareScrollViewProps and KeyboardToolbar prop resolution', () => {
  it('resolves upstream KeyboardAwareScrollViewProps through package self-import', () => {
    const file = join(
      KC_ROOT,
      'src/components/KeyboardAwareScrollView/index.tsx',
    );
    const members = inputsOf(
      t.tsTypeReference(t.identifier('KeyboardAwareScrollViewProps')),
      { file, readFile: readSource },
    );
    const names = members.map(each => each.name);
    expect(names).toContain('bottomOffset');
    expect(names).toContain('disableScrollOnKeyboardHide');
    expect(names).toContain('enabled');
    expect(names).toContain('extraKeyboardSpace');
    expect(names).toContain('mode');
    expect(names).toContain('ScrollViewComponent');
    expect(names).toContain('keyboardShouldPersistTaps');
    expect(names).toContain('horizontal');
  });

  it('ports a self-importing ScrollViewProps component with strict AOT', async () => {
    const ported = portSource(
      'angular-self-import-scroll',
      SELF_IMPORT_SCROLL_FILES,
      PORT_TARGET.angular,
      { entryFile: 'src/index.ts' },
    );
    expect(statusOf(ported, 'SampleScroll')).toBe('ported');
    const emitted = readFileSync(join(ported.outDir, 'src/scroll.ts'), 'utf8');
    expect(emitted).toContain('bottomOffset');
    expect(emitted).toContain('enabled');
  });

  it('ports a React.FC<Props> & { Static } compound component under strict AOT with live reactive updates', async () => {
    const ported = portSource(
      'angular-compound-toolbar-fc',
      COMPOUND_TOOLBAR_FILES,
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'CompoundToolbar')).toBe('ported');

    const aotOut = join(ported.outDir, '..', 'aot');
    buildAngularPort(ported.outDir, ['index.ts'], aotOut, ported.outDir);

    const mod = (await import(join(aotOut, 'index.js'))) as {
      CompoundToolbar: Parameters<typeof registerComposedComponent>[1];
    };
    registerComposedComponent('ToolbarApp');

    const doneText = signal('Close');
    const enabled = signal(true);

    @Component({
      selector: 'ToolbarApp',
      standalone: true,
      imports: [mod.CompoundToolbar as never],
      template: `<CompoundToolbar
        testID="tb"
        [doneText]="doneText()"
        [enabled]="enabled()"
      />`,
    })
    class ToolbarApp {
      readonly doneText = doneText;
      readonly enabled = enabled;
    }

    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const root = 91_211;
    mount(root, ToolbarApp);

    try {
      await tick();
      expect(live.serialize(live.appRoot())).toContain('Close');

      doneText.set('Save');
      await tick();
      expect(live.serialize(live.appRoot())).toContain('Save');

      enabled.set(false);
      await tick();
      expect(live.serialize(live.appRoot())).toContain('Disabled');
    } finally {
      unmount(root);
    }
  });

  it('refuses bare package imports that do not match the package itself', () => {
    const ported = portSource(
      'angular-external-props-refused',
      { 'index.tsx': UNKNOWN_PACKAGE_PROPS },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'ExternalComp')).toBe(
      'props base ExternalProps has members no input can be listed for',
    );
  });

  it('refuses ambiguous double React.FC intersections', () => {
    const ported = portSource(
      'angular-double-fc-refused',
      { 'index.tsx': DOUBLE_FC_INTERSECTION },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'DoubleFc')).toBe(
      'no props type to list the inputs from',
    );
  });

  it('refuses non-FC intersection annotations', () => {
    const ported = portSource(
      'angular-non-fc-refused',
      { 'index.tsx': NON_FC_INTERSECTION },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'NotFc')).toBe(
      'no props type to list the inputs from',
    );
  });
});
