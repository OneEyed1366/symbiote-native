import '../../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck.ts';
import { portSource } from '../rules-harness.ts';
import { PORT_TARGET } from '../targets.ts';

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  '%s hook result in markup',
  target => {
    it('keeps a destructured hook result used by another hook and a spread attribute', () => {
      const port = portSource(
        'hook-template-binding-' + target,
        {
          'index.ts': `export { Chat } from './Chat';`,
          'Chat.tsx': `
        import { View } from 'react-native';
        function useChat() { return { contentOffsetY: 1, padding: 2 }; }
        function usePadding(options: { contentOffsetY: number }) { return options.contentOffsetY; }
        export function Chat() {
          const { contentOffsetY, padding } = useChat();
          const total = usePadding({ contentOffsetY });
          return <View {...{ testID: String(contentOffsetY) }} accessibilityLabel={String(padding + total)} />;
        }
      `,
        },
        target,
      );
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });
  },
);
