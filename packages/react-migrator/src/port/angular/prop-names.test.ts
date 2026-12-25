// An Angular input is a member of the props type, seen through TypeScript's wrappers
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parse } from '@babel/parser';
import { describe, expect, it, onTestFinished } from 'vitest';
import { babelTypes as t } from '../../source-graph';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';
import { inputsOf } from './prop-names';

function inputsOfAlias(source: string) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript'] });
  const [alias] = ast.program.body;
  if (!t.isTSTypeAliasDeclaration(alias))
    throw new Error('the source is no type alias');
  const readFile = () => ast;
  return inputsOf(alias.typeAnnotation, { file: 'props.ts', readFile });
}

function inputsFromFiles(
  files: Record<string, string>,
  entry: string,
  aliasName: string,
) {
  const dir = mkdtempSync(join(tmpdir(), 'prop-names-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  const readFile = (file: string) =>
    parse(readFileSync(file, 'utf8'), {
      sourceType: 'module',
      plugins: ['typescript'],
    });
  const entryPath = join(dir, entry);
  const ast = readFile(entryPath);
  const alias = ast.program.body.find(
    stmt => t.isTSTypeAliasDeclaration(stmt) && stmt.id.name === aliasName,
  );
  if (!t.isTSTypeAliasDeclaration(alias))
    throw new Error(`type alias ${aliasName} not found in ${entry}`);
  return inputsOf(alias.typeAnnotation, { file: entryPath, readFile });
}

describe('the inputs of a props type', () => {
  it('keeps scroll and keyboard inputs together through an aliased import', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': `import type { ScrollViewProps as RNScrollViewProps } from 'react-native';
        type P = React.PropsWithChildren<{ bottomOffset?: number } & RNScrollViewProps>;`,
      },
      'index.ts',
      'P',
    );
    for (const name of [
      'bottomOffset',
      'keyboardShouldPersistTaps',
      'refreshControl',
      'onScroll',
      'snapToOffsets',
    ]) {
      expect(inputs).toContainEqual({ name, isRequired: false });
    }
  });

  it('keeps required list inputs and removes the replaced scroll renderer', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': `import type { FlatListProps as RNFlatListProps } from 'react-native';
        type P<T> = Omit<RNFlatListProps<T>, 'renderScrollComponent' | 'ref'>;`,
      },
      'index.ts',
      'P',
    );
    expect(
      inputs
        .filter(input => input.isRequired)
        .map(input => input.name)
        .sort(),
    ).toEqual(['data', 'renderItem']);
    expect(inputs).toContainEqual({ name: 'onEndReached', isRequired: false });
    expect(inputs.map(input => input.name)).not.toContain(
      'renderScrollComponent',
    );
  });

  it.each([
    ['TouchableOpacityProps', 'activeOpacity'],
    ['TouchableHighlightProps', 'underlayColor'],
    ['TouchableNativeFeedbackProps', 'background'],
    ['TouchableWithoutFeedbackProps', 'delayPressIn'],
  ])('includes inherited and own inputs of %s', (base, field) => {
    const inputs = inputsFromFiles(
      {
        'index.ts': `import type { ${base} as Native } from 'react-native';
        interface Generic extends Omit<Native, 'hitSlop'> { containerStyle?: unknown }
        type P = Generic;`,
      },
      'index.ts',
      'P',
    );
    const names = inputs.map(input => input.name);
    expect(names).toEqual(
      expect.arrayContaining([field, 'onPress', 'containerStyle']),
    );
    expect(names).not.toContain('hitSlop');
  });

  it('preserves optionality through object mappings and filters named key groups', () => {
    const inputs = inputsFromFiles(
      {
        'types.ts': `type Mapped<T> = { [K in keyof T]: T[K] | { value: T[K] } };
        export type Shared<T> = T extends object ? Mapped<T> : never;
        export type Events = 'hover' | 'press';`,
        'index.ts': `import type { Shared, Events } from './types';
        interface Raw { enabled?: boolean }
        type P = Omit<Shared<{ hover: number; press: number; enabled?: boolean; active?: boolean; label: string }>, Events | keyof Raw>;`,
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'active', isRequired: false },
      { name: 'label', isRequired: true },
    ]);
  });

  it('lists the native drawer renderer as required', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': `import type { DrawerLayoutAndroidProps as Native } from 'react-native';
        type P = PropsWithChildren<Native>;`,
      },
      'index.ts',
      'P',
    );
    expect(inputs).toContainEqual({
      name: 'renderNavigationView',
      isRequired: true,
    });
    expect(inputs).toContainEqual({ name: 'drawerWidth', isRequired: false });
  });

  it('applies optional modifiers to mapped inputs', () => {
    expect(
      inputsOfAlias('type P = { [K in keyof { a: string }]?: string };'),
    ).toEqual([{ name: 'a', isRequired: false }]);
    expect(
      inputsOfAlias('type P = { [K in keyof { a?: string }]-?: string };'),
    ).toEqual([{ name: 'a', isRequired: true }]);
  });

  it('refuses a cyclic group of omitted keys', () => {
    expect(() =>
      inputsFromFiles(
        {
          'index.ts': `type A = B; type B = A; type P = Omit<{ a: string }, A>;`,
        },
        'index.ts',
        'P',
      ),
    ).toThrow('Omit');
  });

  it('refuses key remapping instead of guessing the resulting inputs', () => {
    expect(() =>
      inputsOfAlias('type P = { [K in keyof { a: string } as "b"]: string };'),
    ).toThrow('props type');
  });

  it('read through Readonly as the members it wraps', () => {
    expect(
      inputsOfAlias('type P = Readonly<{ a: string; b?: number }>;'),
    ).toEqual([
      { name: 'a', isRequired: true },
      { name: 'b', isRequired: false },
    ]);
  });

  it('read through Readonly around an intersection', () => {
    expect(
      inputsOfAlias('type P = Readonly<{ a: string } & { b: number }>;'),
    ).toEqual([
      { name: 'a', isRequired: true },
      { name: 'b', isRequired: true },
    ]);
  });

  it('read through Partial as optional members', () => {
    expect(inputsOfAlias('type P = Partial<{ a: string }>;')).toEqual([
      { name: 'a', isRequired: false },
    ]);
  });

  it('read through Required as required members', () => {
    expect(inputsOfAlias('type P = Required<{ a?: string }>;')).toEqual([
      { name: 'a', isRequired: true },
    ]);
  });

  it('read through Omit without the member it names', () => {
    expect(
      inputsOfAlias("type P = Omit<{ a: string; b: number }, 'b'>;"),
    ).toEqual([{ name: 'a', isRequired: true }]);
  });

  it('read through Omit without every member of a union of names', () => {
    expect(
      inputsOfAlias(
        "type P = Omit<{ a: string; b: number; c: number }, 'a' | 'c'>;",
      ),
    ).toEqual([{ name: 'b', isRequired: true }]);
  });

  it('read through Omit without the members of the object the keys come from', () => {
    expect(
      inputsOfAlias(
        'type P = Omit<{ a: string; b: number }, keyof { a: string }>;',
      ),
    ).toEqual([{ name: 'b', isRequired: true }]);
  });

  it('read through Pick as only the members it names', () => {
    expect(
      inputsOfAlias("type P = Pick<{ a: string; b: number }, 'b'>;"),
    ).toEqual([{ name: 'b', isRequired: true }]);
  });

  it.each([
    'react-native',
    'react-native/Libraries/Components/View/ViewPropTypes',
  ])(
    'leave out the view props that %s names, the element has them already',
    module => {
      const source = `import type { ViewProps } from '${module}';\ntype P = ViewProps & { a: string };`;
      const file = parse(source, {
        sourceType: 'module',
        plugins: ['typescript'],
      });
      const [, alias] = file.program.body;
      if (!t.isTSTypeAliasDeclaration(alias))
        throw new Error('the source is no type alias');
      const inputs = inputsOf(alias.typeAnnotation, {
        file: 'props.ts',
        readFile: () => file,
      });

      expect(inputs).toEqual([{ name: 'a', isRequired: true }]);
    },
  );

  it('list the responder handlers that react-native names, which a class takes as inputs', () => {
    const source =
      "import type { GestureResponderHandlers } from 'react-native';\ntype P = GestureResponderHandlers & { a: string };";
    const file = parse(source, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    const [, alias] = file.program.body;
    if (!t.isTSTypeAliasDeclaration(alias))
      throw new Error('the source is no type alias');
    const names = inputsOf(alias.typeAnnotation, {
      file: 'props.ts',
      readFile: () => file,
    }).map(each => each.name);

    expect(names).toEqual(
      expect.arrayContaining([
        'a',
        'onResponderGrant',
        'onStartShouldSetResponder',
      ]),
    );
    expect(names).toHaveLength(13);
  });

  it('refuse Omit of keys that no name can be read from', () => {
    expect(() => inputsOfAlias('type P = Omit<{ a: string }, Keys>;')).toThrow(
      'Omit',
    );
  });

  it('read through PropsWithChildren as the members it wraps', () => {
    expect(
      inputsOfAlias('type P = PropsWithChildren<{ visible: boolean }>;'),
    ).toEqual([{ name: 'visible', isRequired: true }]);
  });

  it('read through React.PropsWithChildren as the members it wraps', () => {
    expect(
      inputsOfAlias('type P = React.PropsWithChildren<{ rounded?: boolean }>;'),
    ).toEqual([{ name: 'rounded', isRequired: false }]);
  });

  it('treat PropsWithChildren<unknown> as having no own inputs', () => {
    expect(inputsOfAlias('type P = PropsWithChildren<unknown>;')).toEqual([]);
  });

  it('treat bare PropsWithChildren as having no own inputs', () => {
    expect(inputsOfAlias('type P = PropsWithChildren;')).toEqual([]);
  });

  it('leave out AccessibilityProps from react-native, the element has them already', () => {
    const source =
      "import type { AccessibilityProps } from 'react-native';\ntype P = AccessibilityProps & { a: string };";
    const file = parse(source, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    const [, alias] = file.program.body;
    if (!t.isTSTypeAliasDeclaration(alias))
      throw new Error('the source is no type alias');
    const inputs = inputsOf(alias.typeAnnotation, {
      file: 'props.ts',
      readFile: () => file,
    });

    expect(inputs).toEqual([{ name: 'a', isRequired: true }]);
  });

  it('follow export * from barrel files to the declaring module', () => {
    const inputs = inputsFromFiles(
      {
        'types/hooks.ts': 'export type OtherProps = { ignored: number };',
        'types/views.ts':
          'export type OverKeyboardViewProps = PropsWithChildren<{ visible: boolean }>;',
        'types/index.ts': "export * from './hooks';\nexport * from './views';",
        'index.ts':
          "import type { OverKeyboardViewProps } from './types';\ntype P = OverKeyboardViewProps;",
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([{ name: 'visible', isRequired: true }]);
  });

  it('follow aliased export type re-exports to the declaring module', () => {
    const inputs = inputsFromFiles(
      {
        'spec.ts':
          'export interface NativeProps { handlerTag?: number; active: boolean; }',
        'host.ts':
          "export type { NativeProps as DetectorProps } from './spec';",
        'index.ts':
          "import type { DetectorProps } from './host';\ntype P = DetectorProps;",
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'handlerTag', isRequired: false },
      { name: 'active', isRequired: true },
    ]);
  });

  it('follow local re-exports of imported types', () => {
    const inputs = inputsFromFiles(
      {
        'inner.ts': 'export type Inner = { enabled?: boolean };',
        'barrel.ts':
          "import type { Inner } from './inner';\nexport type { Inner as Outer };",
        'index.ts': "import type { Outer } from './barrel';\ntype P = Outer;",
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([{ name: 'enabled', isRequired: false }]);
  });

  it('refuse cyclic export * from barrels without recursing forever', () => {
    expect(() =>
      inputsFromFiles(
        {
          'a.ts': "export * from './b';",
          'b.ts': "export * from './a';",
          'index.ts': "import type { Missing } from './a';\ntype P = Missing;",
        },
        'index.ts',
        'P',
      ),
    ).toThrow('props base Missing');
  });

  it('read through an interface extending Omit of another interface', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': [
          'interface Base { a: string; b?: number; c: boolean }',
          "interface Child extends Omit<Base, 'b'> { d?: string }",
          'type P = Child;',
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'a', isRequired: true },
      { name: 'c', isRequired: true },
      { name: 'd', isRequired: false },
    ]);
  });

  it('read through an interface extending PropsWithChildren', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': [
          'interface Native { unstable_forceActive?: boolean }',
          'interface Root extends PropsWithChildren<Native> {}',
          'type P = Root;',
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'unstable_forceActive', isRequired: false },
    ]);
  });

  it('read through an interface extending a generic type alias', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': [
          'type Base<TPayload> = { enabled?: boolean; onEvent?: (p: TPayload) => void };',
          'interface Child extends Base<{ x: number }> { extra?: string }',
          'type P = Child;',
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'enabled', isRequired: false },
      { name: 'onEvent', isRequired: false },
      { name: 'extra', isRequired: false },
    ]);
  });

  it('read through a generic interface whose type parameters only appear in member types', () => {
    const inputs = inputsFromFiles(
      {
        'common.ts': [
          'interface Common { userSelect?: string }',
          'export interface NativeDetectorProps<TConfig, TData> extends Common { gesture: TConfig; data?: TData }',
        ].join('\n'),
        'index.ts': [
          "import type { NativeDetectorProps } from './common';",
          'type P = NativeDetectorProps<TConfig, TData>;',
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'userSelect', isRequired: false },
      { name: 'gesture', isRequired: true },
      { name: 'data', isRequired: false },
    ]);
  });

  it('substitute concrete type arguments when a generic type parameter is intersected', () => {
    const inputs = inputsFromFiles(
      {
        'common.ts': 'export type WithExtra<T> = T & { extra: number };',
        'index.ts': [
          "import type { WithExtra } from './common';",
          'type Inner = { a: string };',
          'type P = WithExtra<Inner>;',
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'a', isRequired: true },
      { name: 'extra', isRequired: true },
    ]);
  });

  it('refuse a generic type whose unbound type parameter is intersected', () => {
    expect(() =>
      inputsFromFiles(
        {
          'common.ts': 'export type WithExtra<T> = T & { extra: number };',
          'index.ts': [
            "import type { WithExtra } from './common';",
            'type P = WithExtra<UnboundParam>;',
          ].join('\n'),
        },
        'index.ts',
        'P',
      ),
    ).toThrow('props base UnboundParam');
  });
});

describe('component inputs from React.FC annotations', () => {
  it('list inputs from a React.FC<Props> annotation on the component variable', () => {
    const port = portSource(
      'angular-fc-typed',
      {
        'index.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          'type ArrowProps = { disabled?: boolean; label: string };',
          'export const Arrow: React.FC<ArrowProps> = ({ disabled, label }) => (',
          '  <View testID={disabled ? label : undefined} />',
          ');',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Arrow')).toBe('ported');
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('disabled');
    expect(output).toContain('label');
  });

  it('list inputs from a FunctionComponent<Props> annotation', () => {
    const port = portSource(
      'angular-function-component',
      {
        'index.tsx': [
          "import type { FunctionComponent } from 'react';",
          "import { View } from 'react-native';",
          'export const Tag: FunctionComponent<{ title: string }> = ({ title }) => (',
          '  <View testID={title} />',
          ');',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Tag')).toBe('ported');
    const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(output).toContain('title');
  });

  it('list inputs from a bare React.FC annotation with no type arguments', () => {
    const port = portSource(
      'angular-fc-bare',
      {
        'index.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          'export const Box: React.FC = ({ children }) => <View>{children}</View>;',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Box')).toBe('ported');
  });

  it('still refuse a component whose parameter and variable both lack a props type', () => {
    const port = portSource(
      'angular-untyped',
      {
        'index.tsx': [
          "import { View } from 'react-native';",
          'export const Untyped = ({ a }) => <View testID={a} />;',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'Untyped')).toBe(
      'no props type to list the inputs from',
    );
  });
});

describe('TextProps and ComponentProps<typeof ...> input resolution', () => {
  it('lists real TextProps inputs from react-native through an alias and drops framework members', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': [
          "import type { TextProps as RNTextProps } from 'react-native';",
          'type P = RNTextProps & { ref?: unknown };',
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    const names = inputs.map(input => input.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'allowFontScaling',
        'numberOfLines',
        'ellipsizeMode',
        'onTextLayout',
        'onPress',
        'onLongPress',
        'selectable',
      ]),
    );
    expect(names).not.toContain('children');
    expect(names).not.toContain('ref');
    expect(inputs.filter(input => input.isRequired)).toEqual([]);
  });

  it('lists ComponentProps<typeof Fn> from a plain function component', () => {
    const inputs = inputsFromFiles(
      {
        'index.ts': [
          "import type { ComponentProps } from 'react';",
          'function Plain(props: { label: string; count?: number }) { return props; }',
          'type P = ComponentProps<typeof Plain>;',
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    expect(inputs).toEqual([
      { name: 'label', isRequired: true },
      { name: 'count', isRequired: false },
    ]);
  });

  it('lists Omit<React.ComponentProps<typeof Wrapper>, ...> through a generic factory call', () => {
    const inputs = inputsFromFiles(
      {
        'handler.ts': [
          'export interface NativeViewGestureHandlerProps {',
          '  enabled?: boolean;',
          '  shouldActivateOnStart?: boolean;',
          '  disallowInterruption?: boolean;',
          '}',
        ].join('\n'),
        'factory.ts': [
          "import type { NativeViewGestureHandlerProps } from './handler';",
          'export default function createNativeWrapper<P>(Component: unknown, config?: Readonly<NativeViewGestureHandlerProps>) {',
          '  const ComponentWrapper = (props: P & NativeViewGestureHandlerProps & { ref?: unknown }) => props;',
          '  return ComponentWrapper;',
          '}',
        ].join('\n'),
        'props.ts': [
          "import type { NativeViewGestureHandlerProps } from './handler';",
          'export interface LegacyRawButtonProps extends NativeViewGestureHandlerProps {',
          '  exclusive?: boolean;',
          '  rippleColor?: number;',
          '  onLayout?: (event: unknown) => void;',
          '}',
        ].join('\n'),
        'index.ts': [
          "import type * as React from 'react';",
          "import createNativeWrapper from './factory';",
          "import type { LegacyRawButtonProps } from './props';",
          'type InnerProps = LegacyRawButtonProps & { needsOffscreenAlphaCompositing?: boolean };',
          'const LegacyRawButtonInner = createNativeWrapper<InnerProps>(null, { shouldCancelWhenOutside: false });',
          "type P = Omit<React.ComponentProps<typeof LegacyRawButtonInner>, 'needsOffscreenAlphaCompositing'>;",
        ].join('\n'),
      },
      'index.ts',
      'P',
    );
    const names = inputs.map(input => input.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'enabled',
        'shouldActivateOnStart',
        'disallowInterruption',
        'exclusive',
        'rippleColor',
        'onLayout',
      ]),
    );
    expect(names).not.toContain('needsOffscreenAlphaCompositing');
    expect(names).not.toContain('ref');
  });

  it('refuses ComponentProps<typeof Missing> when the value cannot be found', () => {
    expect(() =>
      inputsFromFiles(
        {
          'index.ts': 'type P = React.ComponentProps<typeof Missing>;',
        },
        'index.ts',
        'P',
      ),
    ).toThrow('has members no input can be listed for');
  });

  it('refuses ComponentProps<typeof ...> for a non-component value', () => {
    expect(() =>
      inputsFromFiles(
        {
          'index.ts': [
            'const NotAComponent = 42;',
            'type P = React.ComponentProps<typeof NotAComponent>;',
          ].join('\n'),
        },
        'index.ts',
        'P',
      ),
    ).toThrow('has members no input can be listed for');
  });

  it('refuses ComponentProps with a qualified typeof target', () => {
    expect(() =>
      inputsFromFiles(
        {
          'index.ts': 'type P = React.ComponentProps<typeof Namespace.Inner>;',
        },
        'index.ts',
        'P',
      ),
    ).toThrow('has members no input can be listed for');
  });

  it('refuses ComponentProps with a non-typeof argument', () => {
    expect(() =>
      inputsFromFiles(
        {
          'index.ts': 'type P = React.ComponentProps<SomeType>;',
        },
        'index.ts',
        'P',
      ),
    ).toThrow('has members no input can be listed for');
  });

  it('refuses ComponentProps<typeof Wrapped> when the factory call lacks a required type argument', () => {
    expect(() =>
      inputsFromFiles(
        {
          'factory.ts': [
            'export default function wrap<P>(c: unknown) {',
            '  const Wrapper = (props: P & { extra?: boolean }) => props;',
            '  return Wrapper;',
            '}',
          ].join('\n'),
          'index.ts': [
            "import wrap from './factory';",
            'const Wrapped = wrap(null);',
            'type P = React.ComponentProps<typeof Wrapped>;',
          ].join('\n'),
        },
        'index.ts',
        'P',
      ),
    ).toThrow('has members no input can be listed for');
  });

  it('refuses ComponentProps when a factory returns a function with no props annotation', () => {
    expect(() =>
      inputsFromFiles(
        {
          'factory.ts': [
            'export default function wrap(c: unknown) {',
            '  return (props) => props;',
            '}',
          ].join('\n'),
          'index.ts': [
            "import wrap from './factory';",
            'const Wrapped = wrap(null);',
            'type P = React.ComponentProps<typeof Wrapped>;',
          ].join('\n'),
        },
        'index.ts',
        'P',
      ),
    ).toThrow('has members no input can be listed for');
  });
});
