// A class with fields and methods is the function component that hands its public methods out
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
} from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// `onPing` is a prop and a private handler at once
const BOX = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { label?: string; onPing?: (count: number) => void };',
  'export class Box extends React.Component<IProps> {',
  '  private count: number = 0;',
  '  boxRef = React.createRef<View>();',
  '  constructor(props: IProps) {',
  '    super(props);',
  '    this.ping = this.ping.bind(this);',
  '  }',
  '  ping(): void {',
  '    this.count = this.count + 1;',
  '    this.onPing();',
  '  }',
  '  getCount = (): number => this.count;',
  // The parameter has the name of the field
  '  reset(count: number): void {',
  '    this.count = count;',
  '  }',
  '  private onPing = (): void => {',
  '    this.props.onPing?.(this.count);',
  '  };',
  '  render() {',
  '    return <View ref={this.boxRef} accessibilityLabel={this.props.label} />;',
  '  }',
  '}',
].join('\n');

const WITH_STATE = BOX.replace(
  '  private count: number = 0;',
  '  state = { count: 0 };',
);
const WITH_LIFECYCLE = BOX.replace(
  '  ping(): void {',
  '  componentDidMount() {}\n  ping(): void {',
);
// A constructor that fills a field has no twin; one that only does something runs once
const BUSY_CONSTRUCTOR = BOX.replace(
  '    super(props);',
  '    super(props);\n    this.count = 1;',
);
const WARNED = BOX.replace(
  '    super(props);',
  "    super(props);\n    if (props.label === undefined) console.warn('no label');",
);

// The defaults of a class held in a constant of the module
const HELD_DEFAULTS = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { label?: string };',
  "const defaultProps: IProps = { label: 'held' };",
  'export class Box extends React.Component<IProps> {',
  '  static defaultProps = defaultProps;',
  '  render() {',
  '    return <View accessibilityLabel={this.props.label} />;',
  '  }',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)(
  'a class with fields and methods, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `class-members-${target}`,
        { 'index.tsx': BOX },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

// No `React.` namespace to take the hooks from, and the export is the default one
const DEFAULT_EXPORTED = [
  "import { Component, createRef } from 'react';",
  "import { View } from 'react-native';",
  'export default class Box extends Component {',
  '  boxRef = createRef<View>();',
  '  focus(): void {',
  '    this.boxRef.current?.focus();',
  '  }',
  '  render() {',
  '    return <View ref={this.boxRef} />;',
  '  }',
  '}',
].join('\n');

describe.each(TARGETS)(
  'a default-exported class with a method, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const files = { 'index.tsx': DEFAULT_EXPORTED };
      const ported = portSource(`class-default-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

// The ref is typed by the element it holds, as a class that hands its calls to a view does
const ELEMENT_TYPED_REF = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { label?: string };',
  'export class Box extends React.Component<IProps> {',
  '  boxRef: React.ElementRef<any> = React.createRef();',
  '  blur: () => void = () => {',
  '    this.boxRef.current?.blur();',
  '  };',
  '  render() {',
  '    return <View accessibilityLabel={this.props.label} ref={this.boxRef} />;',
  '  }',
  '}',
].join('\n');

describe.each([...TARGETS, PORT_TARGET.angular])(
  'a ref typed by its element, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `class-element-ref-${target}`,
        { 'index.tsx': ELEMENT_TYPED_REF },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

it.each([PORT_TARGET.vueTsx, PORT_TARGET.solid, PORT_TARGET.angular])(
  'types delegated child methods in %s',
  target => {
    const parent = ELEMENT_TYPED_REF.replace(
      "import { View } from 'react-native';",
      "import { View } from './Child';",
    ).replace(
      '  render()',
      '  focus() { this.boxRef.current?.focus(); }\n  render()',
    );
    const child = `
    import React from 'react';
    import { View as NativeView } from 'react-native';
    type IHandle = { blur(): void; focus(): void };
    type IProps = { accessibilityLabel?: string };
    export const View = React.forwardRef<IHandle, IProps>((props, ref) => {
      React.useImperativeHandle(ref, () => ({ blur() {}, focus() {} }));
      return <NativeView {...props} />;
    });
  `;
    const result = portSource(
      `delegate-${target}`,
      { 'index.tsx': parent, 'Child.tsx': child },
      target,
    );
    expect(statusOf(result, 'Box')).toBe('ported');
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  },
);

it('types a Solid handle when the platform fallback has no contextual ref type', () => {
  const parent = ELEMENT_TYPED_REF.replace(
    "import { View } from 'react-native';",
    "import View from './Child';",
  );
  const port = portSource(
    'delegate-platform',
    {
      'index.tsx': parent,
      'Child.tsx': `import { View } from 'react-native';
      export default function Child(props: Record<string, unknown>) { return <View {...props} />; }`,
      'Child.ios.tsx': `import React from 'react';
      import { View } from 'react-native';
      type Handle = { blur(): void };
      const Child = React.forwardRef<Handle, { accessibilityLabel?: string }>((props, ref) => {
        React.useImperativeHandle(ref, () => ({ blur() {} }));
        return <View {...props} />;
      });
      export default Child;`,
    },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'Box')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

// A class builds its prototype methods before any field, so a field may take one
const FIELD_FROM_METHOD = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'const twice = (read: () => number) => () => read() * 2;',
  'export class Box extends React.Component {',
  '  doubled = twice(this.getBase);',
  '  getBase(): number {',
  '    return 1;',
  '  }',
  '  render() {',
  '    return <View accessibilityLabel={String(this.doubled())} />;',
  '  }',
  '}',
].join('\n');

describe.each(TARGETS)(
  'a field initialised from a method, in a %s port',
  target => {
    it('passes tsc', () => {
      const files = { 'index.tsx': FIELD_FROM_METHOD };
      const ported = portSource(
        `class-field-from-method-${target}`,
        files,
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

describe('the handle type of a lowered class', () => {
  it('is exported with the signatures of the public methods', () => {
    const ported = portSource(
      'class-handle-type',
      { 'index.tsx': BOX },
      PORT_TARGET.vueSfc,
    );
    const index = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');

    expect(index).toContain('export type IBoxHandle');
    expect(index).toMatch(/getCount: \(\) => number/);
    expect(index).toMatch(/reset: \(count: number\) => void/);
    expect(index).not.toContain('_onPing');
  });
});

describe('a class with a member that has no twin', () => {
  it.each([
    ['state', WITH_STATE],
    ['componentDidMount', WITH_LIFECYCLE],
  ])('keeps a class with `%s`', (name, source) => {
    const ported = portSource(
      `class-kept-${name}`,
      { 'index.tsx': source },
      PORT_TARGET.vueSfc,
    );
    expect(statusOf(ported, 'Box')).toBe('ported');
  });

  it.each([
    [
      'shouldComponentUpdate',
      BOX.replace(
        '  ping(): void {',
        '  shouldComponentUpdate() { return true; }\n  ping(): void {',
      ),
    ],
    ['constructor', BUSY_CONSTRUCTOR],
  ])('is refused by the name of `%s`', (name, source) => {
    const ported = portSource(
      `class-refused-${name}`,
      { 'index.tsx': source },
      PORT_TARGET.vueSfc,
    );

    expect(statusOf(ported, 'Box')).toContain(name);
  });
});

type IBoxHandle = {
  ping: () => void;
  getCount: () => number;
  onPing?: unknown;
};

const ROOT_TAG = 90_620;
const run = portSource(
  'class-members-run',
  { 'index.tsx': BOX },
  PORT_TARGET.vueSfc,
);
const port: { Box: Component } = await import(
  /* @vite-ignore */ `${run.outDir}/index.ts`
);
const warned = portSource(
  'class-members-warned',
  { 'index.tsx': WARNED },
  PORT_TARGET.vueSfc,
);
const warning: { Box: Component } = await import(
  /* @vite-ignore */ `${warned.outDir}/index.ts`
);
installRecordingFabric();

describe.each(TARGETS)(
  'what a constructor does besides binding, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `class-warned-${target}`,
        { 'index.tsx': WARNED },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

describe.each(TARGETS)(
  'class defaults held in a constant, in a %s port',
  target => {
    it('become the defaults of the props, with nothing left unread', () => {
      const files = { 'index.tsx': HELD_DEFAULTS };
      const ported = portSource(`class-held-defaults-${target}`, files, target);

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

// A local of the render has the name of the prop it is made from
const SAME_NAME = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { label?: string };',
  'export class Box extends React.Component<IProps> {',
  '  render() {',
  "    const label = this.props.label ?? 'none';",
  '    return <View testID="same-name" accessibilityLabel={label} />;',
  '  }',
  '}',
].join('\n');

describe.each(TARGETS)(
  'a render local named as its prop, in a %s port',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `class-same-name-${target}`,
        { 'index.tsx': SAME_NAME },
        target,
      );

      expect(statusOf(ported, 'Box')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);

describe('what a constructor does, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('happens once, whatever changes later', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const label = ref<string | undefined>(undefined);
    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(warning.Box, { label: label.value }) }),
    );
    await nextTick();
    label.value = 'a';
    await nextTick();
    label.value = undefined;
    await nextTick();
    const heard = warn.mock.calls.flat();
    warn.mockRestore();

    expect(heard).toEqual(['no label']);
  });
});

describe('the handle of a lowered class, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('runs the public methods over the same fields, and calls the prop', async () => {
    const seen: number[] = [];
    const handle = shallowRef<IBoxHandle | null>(null);
    const onPing = (count: number): void => void seen.push(count);

    mount(
      ROOT_TAG,
      defineComponent({ render: () => h(port.Box, { ref: handle, onPing }) }),
    );
    await nextTick();
    handle.value?.ping();
    handle.value?.ping();

    expect(seen).toEqual([1, 2]);
    expect(handle.value?.getCount()).toBe(2);
    expect(handle.value?.onPing).toBeUndefined();
    expect(readFileSync(join(run.outDir, 'Box.vue'), 'utf8')).toContain(
      'defineExpose(',
    );
  });
});
