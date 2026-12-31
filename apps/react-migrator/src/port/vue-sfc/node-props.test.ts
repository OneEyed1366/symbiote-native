import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('element-typed props rendered as children in templates', () => {
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
    'draws a node prop from an indexed/imported props type through DrawNode rather than text in %s',
    target => {
      const ported = portSource(
        `node-prop-template-${target}`,
        {
          'index.js': "export { default as Masked } from './Masked';",
          'MaskedTypes.js': [
            '/** @flow */',
            "import type { Node } from 'react';",
            'export type MaskProps = Partial<{ style?: object }> & Readonly<{',
            '  maskElement: Node,',
            '}>;',
          ].join('\n'),
          'Masked.js': [
            '/** @flow */',
            "import * as React from 'react';",
            "import { View } from 'react-native';",
            "import type { MaskProps } from './MaskedTypes';",
            'export default class Masked extends React.Component<MaskProps> {',
            '  render() {',
            '    const { maskElement, children, ...rest } = this.props;',
            '    return (',
            '      <View {...rest}>',
            '        <View pointerEvents="none">{maskElement}</View>',
            '        {children}',
            '      </View>',
            '    );',
            '  }',
            '}',
          ].join('\n'),
        },
        target,
      );
      const ext = target === PORT_TARGET.vueSfc ? 'vue' : 'svelte';
      const files = readdirSync(ported.outDir).filter(name =>
        name.endsWith(`.${ext}`),
      );
      expect(files.length).toBeGreaterThan(0);
      const code = files
        .map(name => readFileSync(join(ported.outDir, name), 'utf8'))
        .join('\n');
      expect(code).toContain('DrawNode');
      expect(code).not.toContain('{{ maskElement }}');
    },
  );
});
