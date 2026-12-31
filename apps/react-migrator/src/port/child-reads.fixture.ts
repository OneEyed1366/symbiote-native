// `extractGradient`, `LinearGradient` and `Stop` of `react-native-svg`, cut to what they ask
const SHAPE = [
  "import { Component } from 'react';",
  'export default class Shape<P> extends Component<P> {}',
].join('\n');

const SPEC = [
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  "import type { ViewProps } from 'react-native';",
  "import type { Int32 } from 'react-native/Libraries/Types/CodegenTypes';",
  'interface NativeProps extends ViewProps { offsets?: ReadonlyArray<Int32>; }',
  "export default codegenNativeComponent<NativeProps>('KeptGradient');",
].join('\n');

const STOPS = [
  "import * as React from 'react';",
  "import { Children } from 'react';",
  "import type { IGradientProps } from './Gradient';",
  'type IStop = React.ReactElement<{ stepOffset?: number; parent?: unknown }>;',
  'export default function readStops(props: IGradientProps, parent: unknown) {',
  '  const stops = props.children',
  '    ? Children.map(props.children, (child) =>',
  '        React.cloneElement(child as IStop, { parent }),',
  '      )',
  '    : [];',
  '  const offsets: number[] = [];',
  '  for (const stop of stops) offsets.push(stop.props.stepOffset ?? 0);',
  '  return { offsets, children: stops };',
  '}',
].join('\n');

const GRADIENT = [
  "import * as React from 'react';",
  "import Shape from './Shape';",
  "import readStops from './readStops';",
  "import Native from './GradientNativeComponent';",
  'export interface IGradientProps {',
  '  testID?: string;',
  '  children?: React.ReactElement[];',
  '}',
  'export default class Gradient extends Shape<IGradientProps> {',
  '  render() {',
  '    return <Native {...readStops(this.props, this)} testID={this.props.testID} />;',
  '  }',
  '}',
].join('\n');

const MARK = [
  "import { Component } from 'react';",
  'export default class Mark extends Component<{ stepOffset?: number; parent?: unknown }> {',
  '  setNativeProps = (): void => undefined;',
  '  render() {',
  '    return null;',
  '  }',
  '}',
].join('\n');

export const CHILD_READS = {
  'index.ts': [
    "export { default as Gradient } from './Gradient';",
    "export { default as Mark } from './Mark';",
  ].join('\n'),
  'Shape.tsx': SHAPE,
  'GradientNativeComponent.ts': SPEC,
  'readStops.ts': STOPS,
  'Gradient.tsx': GRADIENT,
  'Mark.tsx': MARK,
};
