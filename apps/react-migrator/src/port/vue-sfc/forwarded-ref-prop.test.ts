import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_FORWARDED_PROP = `
import React from 'react';
import { View } from 'react-native';

type InnerProps = {
  innerRef?: React.Ref<React.ComponentRef<typeof View>>;
  testID?: string;
  children?: React.ReactNode;
};

export function InnerButton({ innerRef, children, ...rest }: InnerProps) {
  return <View ref={innerRef} {...rest}>{children}</View>;
}

export const LegacyBaseButton = ({
  ref,
  ...props
}: Omit<InnerProps, 'innerRef'> & {
  ref?: React.Ref<React.ComponentRef<typeof View>> | undefined;
}) => <InnerButton innerRef={ref} {...props} />;
`;

const NON_ROOT_FORWARDED_PROP = `
import React from 'react';
import { View } from 'react-native';

type InnerProps = {
  innerRef?: React.Ref<React.ComponentRef<typeof View>>;
};

export function InnerButton({ innerRef }: InnerProps) {
  return <View ref={innerRef} />;
}

export const WrappedButton = ({
  ref,
}: {
  ref?: React.Ref<React.ComponentRef<typeof View>> | undefined;
}) => (
  <View>
    <InnerButton innerRef={ref} />
  </View>
);
`;

describe('forwarded ref passed as a prop in vue-sfc', () => {
  it('drops the forwarded ref prop on the sole root element and typechecks', () => {
    const result = portSource(
      'vue-sfc-root-forwarded-ref-prop',
      { 'index.tsx': ROOT_FORWARDED_PROP },
      PORT_TARGET.vueSfc,
    );

    expect(statusOf(result, 'LegacyBaseButton')).toBe('ported');
    expect(typecheckPort(result.outDir, PORT_TARGET.vueSfc)).toEqual([]);
    const button = readFileSync(
      join(result.outDir, 'LegacyBaseButton.vue'),
      'utf8',
    );
    expect(button).not.toContain(':innerRef="ref"');
  });

  it('keeps the attribute untouched when passed below the root element', () => {
    const result = portSource(
      'vue-sfc-non-root-forwarded-ref-prop',
      { 'index.tsx': NON_ROOT_FORWARDED_PROP },
      PORT_TARGET.vueSfc,
    );

    expect(statusOf(result, 'WrappedButton')).toBe('ported');
    const wrapped = readFileSync(
      join(result.outDir, 'WrappedButton.vue'),
      'utf8',
    );
    expect(wrapped).toContain(':innerRef="ref"');
  });
});
