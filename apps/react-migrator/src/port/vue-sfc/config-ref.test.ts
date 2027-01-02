import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const GESTURE_CONFIG_SOURCE = `
import type React from 'react';

export interface CommonGestureConfig {
  enabled?: boolean;
}

export interface BaseGestureConfig
  extends CommonGestureConfig,
    Record<string, unknown> {
  ref?: React.MutableRefObject<BaseGesture | undefined>;
}

export class BaseGesture {
  public config: BaseGestureConfig = {};

  withRef(ref: React.MutableRefObject<BaseGesture | undefined>) {
    this.config.ref = ref;
    return this;
  }

  initialize() {
    if (this.config.ref) {
      this.config.ref.current = this;
    }
  }
}
`;

const COMPONENT_PROP_REF_SOURCE = `
import React from 'react';
import { View } from 'react-native';

export interface ButtonProps {
  label: string;
  ref?: React.Ref<unknown>;
}

export function MyButton(props: ButtonProps) {
  return <View accessibilityLabel={props.label} />;
}
`;

describe('non-props ref fields', () => {
  it.each([
    PORT_TARGET.vueSfc,
    PORT_TARGET.vueTsx,
    PORT_TARGET.svelte,
    PORT_TARGET.solid,
  ] as const)(
    'retains MutableRefObject ref field on config interface when .ref.current is accessed in %s',
    target => {
      const ported = portSource(
        `config-ref-${target}`,
        {
          'index.ts': "export { BaseGesture } from './gesture';",
          'gesture.ts': GESTURE_CONFIG_SOURCE,
        },
        target,
      );
      const code = readFileSync(join(ported.outDir, 'gesture.ts'), 'utf8');
      expect(code).toMatch(
        /ref\?:\s*React\.MutableRefObject<BaseGesture \| undefined>;/,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte] as const)(
    'still drops component prop ref in %s',
    target => {
      const ported = portSource(
        `prop-ref-dropped-${target}`,
        {
          'index.ts': "export { MyButton } from './MyButton';",
          'MyButton.tsx': COMPONENT_PROP_REF_SOURCE,
        },
        target,
      );
      const filename =
        target === PORT_TARGET.vueSfc ? 'MyButton.vue' : 'MyButton.svelte';
      const code = readFileSync(join(ported.outDir, filename), 'utf8');
      expect(code).not.toMatch(/ref\?:\s*React\.Ref/);
    },
  );
});
