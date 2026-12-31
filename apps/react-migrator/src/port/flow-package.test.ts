// A package written in Flow ports to the same TypeScript a hand-typed one would
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it('accepts timestamps only for converted fields of Flow options', async () => {
  const port = portSource(
    'flow-date-input',
    {
      'types.js': `// @flow
      export type Props = { start: Date, untouched: Date };
      export type Options = Props & { display?: string };
    `,
      'convert.js': `// @flow
      import type { Options } from './types';
      export function convert(options: Options | { end: Date }, ...keys: Array<string>) {
        keys.forEach(key => {
          const item = options[key];
          if (Object.prototype.toString.call(item) === '[object Date]') {
            options[key] = item.getTime();
          }
        });
      }
    `,
      'index.js': `// @flow
      import { convert as prepare } from './convert';
      import type { Options, Props } from './types';
      export function original(props: Props) { return props.start.getTime(); }
      export function dynamic(props: { start: Date | number, untouched: Date }, key: 'start' | 'untouched') {
        prepare(props, key);
        return props.start instanceof Date ? props.start.getTime() : props.start;
      }
      export type DateInput = string;
      function native(input: { start: number, untouched: Date }) {
        return [input.start, input.untouched.getTime()];
      }
      export class Dialog {
        static second(input: Options) {
          prepare(input, 'untouched');
          return input.start.getTime();
        }
        static open(input: Options) {
          prepare(input, 'start');
          input.start.toFixed();
          return native(input);
        }
      }
      export const show = (start: number) => Dialog.open({ start, untouched: new Date(7), extra: true });
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
  const { show, Dialog } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  expect(show(14)).toEqual([14, 7]);
  expect(Dialog.open({ start: new Date(11), untouched: new Date(9) })).toEqual([
    11, 9,
  ]);
});

it('preserves nullable options forwarded to a Flow Android native method', () => {
  const port = portSource(
    'flow-optional-native',
    {
      'index.js': `// @flow
      export { default } from './dialog';
    `,
      'types.js': `// @flow
      type Interval = ?(1 | 2);
      export type Options = { enabled?: ?boolean, title?: string, interval?: Interval };
    `,
      'dialog.android.js': `// @flow
      import Module from './specs/NativeDialog';
      import type { Options } from './types';
      export default class Dialog {
        static open(input: Options) { return Module.open(input); }
      }
    `,
      'specs/NativeDialog.js': `// @flow
      import type { TurboModule } from 'react-native';
      import { TurboModuleRegistry } from 'react-native';
      type Fields = $ReadOnly<{ enabled?: boolean, title?: string, interval?: number }>;
      export interface Spec extends TurboModule {
        +open: (input: Fields) => Promise<boolean>;
      }
      export default (TurboModuleRegistry.getEnforcing<Spec>('Dialog'): ?Spec);
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('preserves arbitrary rejections passed straight from a Flow catch to a callback', async () => {
  const port = portSource(
    'flow-catch-handler',
    {
      'options.js': `// @flow
      export type Options = $ReadOnly<{ fail?: (Error) => void, checked?: (Error) => void }>;
      export type Other = { fail: (Error) => void };
    `,
      'index.js': `// @flow
      import type { Options, Other } from './options';
      export async function run(props: Options, open: () => Promise<void>) {
        const { fail: notify, checked } = props;
        try { await open(); } catch (reason) {
          notify && notify(reason);
          if (reason instanceof Error) checked && checked(reason);
        }
      }
      export const known: Other = { fail: error => error.message.trim() };
      export const options: Options = { checked: error => error.message.trim() };
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
  const { run } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const seen: unknown[] = [];
  const fail = (reason: unknown) => seen.push(reason);
  const error = new Error('failure');
  await run({ fail }, () => Promise.reject('cancelled'));
  await run({ fail }, () => Promise.reject(error));
  expect(seen).toEqual(['cancelled', error]);
  expect(seen[1]).toBe(error);
});

it('keeps imported actions missing from an awaited Flow result', async () => {
  const port = portSource(
    'flow-result-actions',
    {
      'actions.js': `// @flow
      export const ACCEPT = 'accept';
      export const OTHER = 'other';
    `,
      'index.js': `// @flow
      import { ACCEPT, OTHER } from './actions';
      type Complete = { event: 'accept', value: number } | { event: 'other', value: string };
      export async function narrow(open: () => Promise<Complete>) {
        const { event, value } = await open();
        switch (event) {
          case ACCEPT: return value.toFixed();
          case OTHER: return value.toUpperCase();
        }
      }
      type Result = { event: 'accept' | 'dismiss', value: number };
      export async function select(open: () => Promise<Result>): Promise<string> {
        const { event: action, value } = await open();
        switch (action) {
          case ACCEPT: return value.toFixed();
          case OTHER: return action;
          default: return 'fallback';
        }
      }
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
  const { select } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const results = ['other', 'accept', 'dismiss'].map(event =>
    select(async () => ({ event, value: 42 })),
  );
  expect(await Promise.all(results)).toEqual(['other', '42', 'fallback']);
});

it('converts tagged dates in place through dynamic Flow keys', async () => {
  const port = portSource(
    'flow-date-fields',
    {
      'index.js': `// @flow
    export function arrayField(items: Array<Date | number>, index: number) {
      const value = items[index];
      if (Object.prototype.toString.call(value) === '[object Date]') {
        items[index] = value.getTime();
      }
    }
    export function nested(items: Array<Date | number>, index: number) {
      const value = items[index];
      if (Object.prototype.toString.call(value) === '[object Date]') {
        items[index] = value.getTime();
        return value.getFullYear();
      }
      return value.toFixed();
    }
    type Options = { start: Date } | { end: Date };
    export function convert(options: Options, ...fields: Array<string>) {
      fields.forEach(function each(field) {
        const item = options[field];
        if (Object.prototype.toString.call(item) === '[object Date]') {
          options[field] = item.getTime();
        }
      });
    }
  `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
  const { convert } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const values = { start: new Date(123), end: 42, other: new Date(456) };
  convert(values, 'start', 'end', 'absent');
  expect(values).toEqual({ start: 123, end: 42, other: new Date(456) });
});

// Angular is left out: it lists the inputs of a component from a props type it can read
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.react,
];

it.each(Object.values(PORT_TARGET))(
  'infers a missing Flow event from both native choices in %s',
  target => {
    const spec = (name: string, value: string) => `
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      interface NativeProps { onPick?: (event: { nativeEvent: { value: ${value} } }) => void }
      export default codegenNativeComponent<NativeProps>('${name}');
    `;
    const port = portSource(
      `flow-choice-event-${target}`,
      {
        'FirstNativeComponent.ts': spec('First', 'number'),
        'LastNativeComponent.ts': spec('Last', 'string'),
        'index.js': `// @flow
        import * as React from 'react';
        import First from './FirstNativeComponent';
        import Last from './LastNativeComponent';
        type Props = { first: boolean };
        export function Choice({ first }: Props) {
          const [selection, setSelection] = React.useState({ current: null });
          const onPick = React.useCallback(({nativeEvent}: MissingEvent) => {
            const {value} = nativeEvent;
            setSelection({ current: value });
            return typeof value === 'number' ? value.toFixed() : value.trim();
          }, []);
          const Chosen = first ? First : Last;
          const attrs = React.useMemo(() => ({ onPick, testID: String(selection.current) }), [onPick, selection]);
          return <Chosen {...attrs} />;
        }
      `,
      },
      target,
    );
    expect(statusOf(port, 'Choice')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([
  PORT_TARGET.react,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.angular,
  PORT_TARGET.svelte,
])('infers omitted fields passed to native choices in %s', target => {
  const spec = (name: string) => `
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      interface NativeProps { label?: string; tint?: number }
      export default codegenNativeComponent<NativeProps>('${name}');
    `;
  const result = portSource(
    `flow-choice-fields-${target}`,
    {
      'FirstNativeComponent.ts': spec('First'),
      'LastNativeComponent.ts': spec('Last'),
      'index.js': `// @flow
        import * as React from 'react';
        import { processColor as convert } from 'react-native';
        import First from './FirstNativeComponent';
        import Last from './LastNativeComponent';
        type Props = $ReadOnly<{| first: boolean |}>;
        export function Choice(props: Props) {
          const { first } = props;
          const Chosen = first ? First : Last;
          const attrs = React.useMemo(() => ({ label: props.label, tint: convert(props.tint) }), [props.label, props.tint]);
          return <Chosen {...attrs} />;
        }
      `,
    },
    target,
  );
  expect(statusOf(result, 'Choice')).toBe('ported');
  expect(typecheckPort(result.outDir, target)).toEqual([]);
});

it.each([
  PORT_TARGET.react,
  PORT_TARGET.solid,
  PORT_TARGET.angular,
  PORT_TARGET.svelte,
])('reads Flow child colors and a defaulted text style in %s', target => {
  const result = portSource(
    `flow-child-colors-${target}`,
    {
      'index.js': `// @flow
        import * as React from 'react';
        import { View, processColor as convert } from 'react-native';
        type Props = { children?: React.Node };
        export function Palette({ children }: Props) {
          const colors = React.Children.toArray(children).map(child => {
            const { tint, style = {}, label } = child.props || {};
            return { label, tint: convert(tint), style: { ...style, color: convert(style.color), size: style.fontSize } };
          });
          const direct = React.Children.toArray<$FlowFixMe>(children).map(row => convert(row.props.color));
          return <View testID={JSON.stringify([colors, direct])} />;
        }
      `,
    },
    target,
  );
  expect(statusOf(result, 'Palette')).toBe('ported');
  expect(typecheckPort(result.outDir, target)).toEqual([]);
});

it.each([
  PORT_TARGET.react,
  PORT_TARGET.solid,
  PORT_TARGET.angular,
  PORT_TARGET.svelte,
])(
  'types a filtered Flow child field passed to a prop callback in %s',
  target => {
    const result = portSource(
      `flow-selected-${target}`,
      {
        'index.js': `// @flow
        import * as React from 'react';
        import { View } from 'react-native';
        type Props = { children?: React.Node, choose?: ?(code: ?(number | string), index: number) => mixed };
        export function Choices(props: Props) {
          const pick = React.useCallback((index: number) => {
            const send = props.choose;
            if (send != null) {
              const rows = React.Children.toArray(props.children).filter(row => row != null);
              const code = rows[index]?.props?.code;
              if (code !== undefined) send(code, index);
            }
          }, [props.choose, props.children]);
          return <View onLayout={() => pick(0)} />;
        }
      `,
      },
      target,
    );
    expect(statusOf(result, 'Choices')).toBe('ported');
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  },
);

it('checks a forwarded Flow callback against the Svelte child that can clear selection', () => {
  const port = portSource(
    'flow-clear-selection',
    {
      'index.js': `// @flow
      import { Parent } from './Parent';
      export function Caller() { return <Parent mode={2} />; }`,
      'Parent.js': `// @flow
      import Child from './Child';
      type Props = $ReadOnly<{ onSelect?: ?(value: string) => mixed, title?: ?string, mode?: number }>;
      export function Parent({ title, ...rest }: Props) {
        return <Child {...rest} mode="fixed" title={title ?? 'none'} />;
      }`,
      'Child.js': `// @flow
      import { View } from 'react-native';
      import * as React from 'react';
      type Props = { onSelect?: ?(value: ?string) => mixed, title: string, mode: string, children?: React.Node };
      export default function Child({ onSelect, title }: Props) {
        return <View testID={title} onLayout={() => onSelect?.(null)} />;
      }`,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'Parent')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
});

it.each([PORT_TARGET.solid, PORT_TARGET.svelte])(
  'accepts forwarded props ignored by Flow fallbacks in %s',
  target => {
    const port = portSource(
      `flow-fallback-${target}`,
      {
        'index.js': `// @flow
      import * as React from 'react';
      import Empty from './Empty';
      import Stub from './Stub';
      export function Parent({ mode, children }: { mode: string, children?: React.Node }) {
        return <><Empty mode={mode}>{children}</Empty><Stub mode={mode}>{children}</Stub></>;
      }
    `,
        'Empty.js': `// @flow
      import { View } from 'react-native';
      export default function Empty() { return <View />; }
    `,
        'Stub.js': `// @flow
      import * as React from 'react';
      import { View } from 'react-native';
      export default class Stub extends React.Component<{}> { render() { return <View />; } }
    `,
      },
      target,
    );
    expect(statusOf(port, 'Parent')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

const FLOW_COMPONENT = [
  '// @flow',
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export type IMode = "date" | "time";',
  'export type IBoxProps = $ReadOnly<{| mode?: ?IMode, onPick?: (mode: IMode, ?number) => void |}>;',
  'export function Box({ mode }: IBoxProps): React.Node {',
  '  return <View accessibilityLabel={mode ?? "none"} />;',
  '}',
];

it.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])(
  'subtracts Flow property names when the %s props no longer have one of them',
  target => {
    const source = [
      '// @flow',
      "import type { ViewProps } from 'react-native';",
      "export type IPropsWithoutChildren = $Diff<ViewProps, {children: ViewProps['children'], onLayout?: Function}>;",
    ].join('\n');
    const port = portSource(
      `flow-omitted-props-${target}`,
      { 'index.js': source },
      target,
    );
    writeFileSync(
      join(port.outDir, 'consumer.ts'),
      [
        "import type { IPropsWithoutChildren } from './index';",
        "type IOmitted = 'children' | 'onLayout';",
        'export const keysRemoved: Extract<keyof IPropsWithoutChildren, IOmitted> extends never ? true : false = true;',
      ].join('\n'),
    );

    expect(statusOf(port, 'IPropsWithoutChildren')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('keeps optional class fields when forwarding to an untyped Flow view', () => {
  const result = portSource(
    'react-flow-loose-child',
    {
      'index.js': `// @flow
      import * as React from 'react';
      import Loose from './Loose';
      type Props = { title?: string };
      export class Form extends React.Component<Props> {
        render(): React.Node { return <Loose {...this.props} />; }
      }
      export function parent() { return <Form />; }`,
      'Loose.js': `// @flow\nexport default function Loose(props: $FlowFixMe) { return props.children; }`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(result.outDir, PORT_TARGET.react)).toEqual([]);
});

it('checks Flow class props forwarded to an Android implementation and a fallback', () => {
  const port = portSource(
    'react-flow-forward',
    {
      'index.js': `// @flow
      import * as React from 'react';
      import Input from './Input';
      import Empty from './Empty';
      type Props = $ReadOnly<{ choose?: ?(value: string) => mixed, title?: ?string }>;
      export class Form extends React.Component<Props> {
        render(): React.Node {
          if (this.props.title) return <Input {...this.props} />;
          return <Empty {...this.props} />;
        }
      }`,
      'Input.js': `// @flow
      type Props = { choose?: ?(value: ?string) => mixed };
      export default function Input(props: Props) { props.choose?.(null); return null; }`,
      'Empty.js': `// @flow\nfunction Empty() { return null; }\nexport default Empty;`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('keeps Flow setter refs, view styles and statics on a React wrapper', () => {
  const port = portSource(
    'react-flow-static',
    {
      'index.js': `// @flow
    import * as React from 'react';
    import { View } from 'react-native';
    import type { ViewProps } from 'react-native/Libraries/Components/View/ViewPropTypes';
    type Props = $ReadOnly<ViewProps & { title: string }>;
    const Input: React.ComponentType<Props & { ref?: React.RefSetter<string> }> = React.forwardRef(
      function Inner(props: Props, ref: React.RefSetter<string>) {
        React.useImperativeHandle(ref, () => props.title);
        return <View style={props.style} />;
      }
    );
    function Row() { return null; }
    Input.Item = Row;
    export default Input;
  `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('resolves a React Flow platform component before its plain fallback', () => {
  const result = portSource(
    'react-flow-platform',
    {
      'index.js': `// @flow
      import Field from './Field';
      export const selected: number = Field.id;`,
      'Field.js': `// @flow\nexport default { id: 'fallback' };`,
      'Field.ios.js': `// @flow\nexport default { id: 2 };`,
      'Field.android.js': `// @flow
      import * as React from 'react';
      export default { id: 1, draw: () => <React.Fragment /> };`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(result.outDir, PORT_TARGET.react)).toEqual([]);
});

it('separates a Flow imperative handle from its native ref in React', () => {
  const result = portSource(
    'react-flow-handle',
    {
      'FieldNativeComponent.ts': `
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      interface NativeProps { label?: string }
      export default codegenNativeComponent<NativeProps>('Field');`,
      'index.js': `// @flow
      import * as React from 'react';
      import Field from './FieldNativeComponent';
      type Props = { label: string };
      type Handle = React.ElementRef<typeof Field>;
      function Input(props: Props, ref: Handle): React.Node {
        const host = React.useRef(null);
        React.useImperativeHandle(ref, () => {
          return { clear: () => { host.current?.setNativeProps({ label: '' }); } };
        });
        return <Field ref={host} label={props.label} />;
      }
      export const Wrapped = React.forwardRef<Props>(Input);
      export class Form extends React.Component<Props> {
        field: React.ElementRef<any> = React.createRef();
        clear() { this.field.current?.clear(); }
        render(): React.Node { return <Wrapped {...this.props} ref={this.field} />; }
      }
    `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(result.outDir, PORT_TARGET.react)).toEqual([]);
});

it('initializes a Flow memo before its first layout dependency read in React', () => {
  const port = portSource(
    'react-flow-layout',
    {
      'index.js': `// @flow
    import * as React from 'react';
    export function useChoice(value: number, select: (index: number) => void) {
      React.useLayoutEffect(() => { select(index); }, [index, select]);
      const [index] = React.useMemo(() => [value], [value]);
      return index;
    }
  `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('types a Flow platform version and discards the cleanup result in React', () => {
  const port = portSource(
    'react-flow-cleanup',
    {
      'index.js': `// @flow
      import { Platform } from 'react-native';
      import { useEffect as effect } from 'react';
      export function useDialog(close: () => Promise<boolean>) {
        effect(() => { return () => close(); }, [close]);
        return parseInt(Platform.Version, 10);
      }
    `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('reports converted Flow declarations to TypeScript in a React port', () => {
  const port = portSource(
    'react-flow-result',
    {
      'index.js': `// @flow
      export function stamp(value: ?Date): number { return value?.getTime() ?? 'missing'; }
    `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([
    expect.stringContaining('not assignable to type'),
  ]);
});

describe('a component written in Flow', () => {
  it.each(TARGETS)('is ported to %s and passes tsc', target => {
    const ported = portSource(
      `flow-package-${target}`,
      { 'index.js': FLOW_COMPONENT.join('\n') },
      target,
    );

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
