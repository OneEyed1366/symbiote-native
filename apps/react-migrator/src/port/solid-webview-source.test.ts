import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each([
  ['android', 'source is old arch'],
  ['ios', 'old arch only'],
])(
  'keeps WebView source props typecheckable in the Solid %s port',
  (platform, reason) => {
    const ported = portSource(
      `solid-webview-source-${platform}`,
      {
        'NativeWebView.ts': `
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      import type { ViewProps } from 'react-native';
      export interface NativeProps extends ViewProps { newSource: { uri: string }; }
      export default codegenNativeComponent<NativeProps>('RNCWebView');
    `,
        'index.tsx': `
      import RNCWebView from './NativeWebView';
      type Props = { uri: string; nativeConfig?: { component?: string } };
      export function WebView({ uri, nativeConfig }: Props) {
        const NativeWebView = nativeConfig?.component || RNCWebView;
        return <NativeWebView
          newSource={{ uri }}
          // @preserve Retain this note on the legacy source.
          // @ts-expect-error ${reason}
          source={{ uri }}
        />;
      }
    `,
      },
      PORT_TARGET.solid,
    );

    expect(statusOf(ported, 'WebView')).toBe('ported');
    const output = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');
    expect(output).toMatch(/\bsource=\{\{\s*uri: props\.uri\s*\}\}/);
    expect(output).toMatch(/\bnewSource=\{\{\s*uri: props\.uri\s*\}\}/);
    expect(output).toContain('Retain this note on the legacy source.');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  },
);
