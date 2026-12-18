import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'delegates to the Android handle but accepts the iOS fallback in %s',
  target => {
    const port = portSource(
      `platform-ref-${target}`,
      {
        'index.js': `// @flow
      import * as React from 'react';
      import Field from './Field';
      import { Platform, View } from 'react-native';
      type Props = { testID?: string };
      export class Form extends React.Component<Props> {
        field: React.ElementRef<any> = React.createRef();
        focus: () => void = () => { this.field.current?.focus(); };
        render(): React.Node {
          if (Platform.OS === 'android') return <Field ref={this.field} {...this.props} />;
          return <View {...this.props} />;
        }
      }`,
        'Field.js': `// @flow
      import { View } from 'react-native';
      export default function Field() { return <View />; }`,
        'Field.android.js': `// @flow
      import * as React from 'react';
      import { View } from 'react-native';
      type Props = { testID?: string };
      const Field = React.forwardRef(function Field(props: Props, ref) {
        React.useImperativeHandle(ref, () => ({ focus() {} }));
        return <View {...props} />;
      });
      export default Field;`,
        'Other.ios.js': '// @flow\nexport const other = 1;',
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status !== 'ported')).toEqual([]);
    expect(
      typecheckPort(
        port.outDir,
        target,
        {},
        { platform: 'ios', entry: port.entryOut },
      ),
    ).toEqual([]);
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('keeps required text children on a platform component', () => {
  const port = portSource(
    'platform-required-text',
    {
      'index.js': `// @flow
      import * as React from 'react';
      import Field from './Field';
      type Props = { mode?: string };
      export default class Form extends React.Component<Props> {
        static defaultProps = { mode: 'brief' };
        render(): React.Node { return <Field {...this.props} />; }
      }`,
      'Field.js': `// @flow
      export default function Field() { return null; }`,
      'Field.ios.js': `// @flow
      import { Text } from 'react-native';
      type Inputs = { children: string };
      export default function Field(props: Inputs) { return <Text>{props.children}</Text>; }`,
    },
    PORT_TARGET.react,
  );
  const errors = typecheckPort(
    port.outDir,
    PORT_TARGET.react,
    {},
    { platform: 'ios', entry: port.entryOut },
  );
  expect(errors).toEqual([
    expect.stringContaining("Property 'children' is missing"),
  ]);
});

it.each(Object.values(PORT_TARGET))(
  'forwards defaults to a nullable Flow platform input in %s',
  target => {
    const port = portSource(
      `platform-forward-${target}`,
      {
        'index.js': `// @flow
      import * as React from 'react';
      import Field from './Field';
      type Props = { mode?: ?string, value?: ?number, testID?: ?string, children?: React.Node };
      export default class Form extends React.Component<Props> {
        static defaultProps = { mode: 'brief' };
        render(): React.Node {
          if (this.props.mode === 'hidden') return null;
          return <Field {...this.props}>{this.props.children}</Field>;
        }
      }`,
        'Field.js': `// @flow
      import { View } from 'react-native';
      export default function Field() { return <View />; }`,
        'Field.ios.js': `// @flow
      import * as React from 'react';
      import { View } from 'react-native';
      import type { ViewProps } from 'react-native';
      type Inputs = $ReadOnly<{ ...ViewProps, value: ?number, hint: ?string, children: React.Node }>;
      export default function Field(props: Inputs) {
        return <View testID={props.hint ?? String(props.value)}>{props.children}</View>;
      }`,
      },
      target,
    );
    expect(port.entries.filter(entry => entry.status !== 'ported')).toEqual([]);
    expect(
      typecheckPort(
        port.outDir,
        target,
        {},
        { platform: 'ios', entry: port.entryOut },
      ),
    ).toEqual([]);
  },
);
