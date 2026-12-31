import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.ts': "export { LottieView } from './LottieView';",
  'types.ts':
    'export type LottieViewProps = { source: string; speed?: number };',
  'LottieView/utils.ts': `export function parsePossibleSources(source: string) {
    return source.startsWith('{') ? { sourceJson: source } : undefined;
  }`,
  'LottieView/index.tsx': `import React from 'react';
    import type { LottieViewProps } from '../types';
    import { parsePossibleSources } from './utils';
    type Props = LottieViewProps & { containerStyle?: object };
    const defaultProps: Props = { source: undefined, speed: 1 };
    export class LottieView extends React.PureComponent<Props> {
      static defaultProps = defaultProps;

      private renderLottieView() {
        const { source, speed } = this.props;
        const sources = parsePossibleSources(source);
        return sources.sourceJson ? speed : null;
      }

      render() {
        if (this.props.source == null) return null;
        return this.renderLottieView();
      }
    }
    export type IDefaultedSource = 'source' extends keyof typeof LottieView.defaultProps ? true : false;
    export const isSourceDefaulted: IDefaultedSource = false;`,
};

describe('Lottie in a React port', () => {
  it('keeps source required and accepts an absent parse result', () => {
    const port = portSource('react-lottie-source', FILES, PORT_TARGET.react);

    expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  });
});
