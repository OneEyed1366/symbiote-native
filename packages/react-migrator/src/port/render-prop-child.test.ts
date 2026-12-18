// A child that is the element a prop function returns: drawn as that element, never printed as text
import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const DIRECT = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type ShownProps = { renderLoading?: () => React.ReactElement };',
  'export const Shown = ({ renderLoading }: ShownProps) => (',
  '  <View>{renderLoading ? renderLoading() : null}</View>',
  ');',
].join('\n');

// The shape of a web view: a local holds what the prop returns, and the local is the child
const THROUGH_LOCAL = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type LoadingProps = { isLoading?: boolean; renderLoading?: () => React.ReactElement };',
  'const fallback = () => <View />;',
  'export const Loading = ({ isLoading, renderLoading }: LoadingProps) => {',
  '  let other = null;',
  '  if (isLoading) other = (renderLoading || fallback)();',
  '  return <View>{other}</View>;',
  '};',
].join('\n');

const PLAIN_TEXT = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  'type LabelProps = { value: number };',
  'export const Label = ({ value }: LabelProps) => <Text>{String(value)}</Text>;',
].join('\n');

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'a child from a render prop, in %s',
  target => {
    it.each([
      ['called in the child', 'Shown', DIRECT],
      ['held by a local', 'Loading', THROUGH_LOCAL],
    ])(
      'is drawn as the element, not printed as text: %s',
      (_label, name, source) => {
        const ported = portSource(
          `render-prop-child-${target}-${name}`,
          { 'index.tsx': source },
          target,
        );

        expect(statusOf(ported, name)).toBe('ported');
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
      },
    );

    it('leaves a child that is plain text alone', () => {
      const ported = portSource(
        `render-prop-child-${target}-plain`,
        { 'index.tsx': PLAIN_TEXT },
        target,
      );

      expect(statusOf(ported, 'Label')).toBe('ported');
    });
  },
);
