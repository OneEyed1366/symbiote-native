// As `SvgProps` of `react-native-svg`: its own event handlers meet those of `ViewProps`
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = {
  'index.ts': [
    'import type {',
    '  GestureResponderEvent,',
    '  GestureResponderHandlers,',
    '  LayoutChangeEvent,',
    '  ViewProps,',
    "} from 'react-native';",
    'type Handlers = {',
    '  onLayout?: (event: LayoutChangeEvent) => void;',
    '};',
    'export interface IResponding extends GestureResponderHandlers {}',
    'export interface IShapeProps extends Handlers, IResponding, ViewProps {}',
    // No handler is required, and a touch is still typed where it is read
    'export const bare: IShapeProps = {};',
    'export const countOf = (event: GestureResponderEvent): number =>',
    '  event.nativeEvent.touches.length;',
  ].join('\n'),
};

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe.each(TARGETS)('a React Native event type in a %s port', target => {
  it("is the adapter's event, so the props still merge", () => {
    const ported = portSource(`event-types-${target}`, SOURCE, target);

    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
