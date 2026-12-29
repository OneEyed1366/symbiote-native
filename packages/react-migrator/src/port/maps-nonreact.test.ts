import { describe, expect, it } from 'vitest';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const NON_REACT_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
] as const;

describe('maps non-React refusal fixes', () => {
  it('ports bare <React.Fragment> without refusing as a JSX member tag', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        'export function Group(props: { show?: boolean }) {',
        '  const { show } = props;',
        '  return (',
        '    <React.Fragment>',
        '      {show ? <View /> : null}',
        '    </React.Fragment>',
        '  );',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-react-fragment-${target}`, files, target);
      expect(statusOf(ported, 'Group'), target).not.toBe('JSX member tag');
      expect(statusOf(ported, 'Group'), target).toBe('ported');
    }
  });

  it('folds React.createRef constructor initializers onto class fields', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'export class CircleBox extends React.Component<ViewProps> {',
        '  private circle: React.RefObject<View | null>;',
        '  constructor(props: ViewProps) {',
        '    super(props);',
        '    this.circle = React.createRef<View>();',
        '  }',
        '  setNativeProps(props: Partial<ViewProps>) {',
        '    this.circle.current?.setNativeProps(props);',
        '  }',
        '  render() {',
        '    const { testID } = this.props;',
        '    return <View testID={testID} ref={this.circle} />;',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-create-ref-ctor-${target}`, files, target);
      expect(statusOf(ported, 'CircleBox'), target).not.toBe(
        'class component member constructor has no rule',
      );
    }
  });

  it('keeps refusing member JSX tags other than bare React.Fragment', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        'const NS = { Item: () => null };',
        'export function Bad() {',
        '  return <NS.Item />;',
        '}',
      ].join('\n'),
    };
    const ported = portSource('maps-other-member-tag', files, PORT_TARGET.vueTsx);
    expect(statusOf(ported, 'Bad')).toBe('JSX member tag');
  });

  it('destructures defaulted body props when every defaulted key is overridden after the spread', () => {
    const files = {
      'index.tsx': [
        "import { View, type ViewProps } from 'react-native';",
        'type IProps = ViewProps & { accessible?: boolean; focusable?: boolean };',
        'export function Callout(props: IProps) {',
        '  const { accessible = false, focusable = false } = props;',
        '  return <View {...props} accessible={accessible} focusable={focusable} />;',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-defaulted-spread-${target}`, files, target);
      expect(statusOf(ported, 'Callout'), target).not.toBe(
        'props taken whole, not destructured',
      );
      expect(statusOf(ported, 'Callout'), target).toBe('ported');
    }
  });

  it('ignores value-less static type-declaration fields on class components', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'export class Overlay extends React.Component<ViewProps> {',
        '  static Animated: unknown;',
        '  render() {',
        '    const { testID } = this.props;',
        '    return <View testID={testID} />;',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-static-type-field-${target}`, files, target);
      expect(statusOf(ported, 'Overlay'), target).not.toBe(
        'class component member Animated has no rule',
      );
      expect(statusOf(ported, 'Overlay'), target).toBe('ported');
    }
  });
});
