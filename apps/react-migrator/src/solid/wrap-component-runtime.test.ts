import { createRoot } from 'solid-js';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const wrapSource = `
import React, { useCallback, type PropsWithChildren, type Ref } from 'react';
type Handle = Ref<unknown> | undefined;
type Capture = (event: string) => boolean;
type Props = PropsWithChildren<{ ref?: Handle; onStartShouldSetResponderCapture?: Capture }>;
function assign(ref: Handle, value: unknown) {
  if (typeof ref === 'function') return ref(value);
  if (ref) ref.current = value;
}
export const Wrap: React.FunctionComponent<Props> = ({
  ref,
  children,
  onStartShouldSetResponderCapture,
}) => {
  let child: any;
  try { child = React.Children.only(children); }
  catch { throw new Error('one element required'); }
  const childRef = child.props.ref as Handle;
  const attach = useCallback((instance: unknown) => {
    const childCleanup = assign(childRef, instance);
    const parentCleanup = assign(ref, instance);
    if (typeof childCleanup !== 'function' && typeof parentCleanup !== 'function') return undefined;
    return () => {
      if (typeof childCleanup === 'function') childCleanup(); else assign(childRef, null);
      if (typeof parentCleanup === 'function') parentCleanup(); else assign(ref, null);
    };
  }, [childRef, ref]);
  const childCapture = child.props.onStartShouldSetResponderCapture as Capture | undefined;
  const onCapture = useCallback((event: string) => {
    onStartShouldSetResponderCapture?.(event);
    return childCapture?.(event) ?? false;
  }, [onStartShouldSetResponderCapture, childCapture]);
  return React.cloneElement(
    child,
    { collapsable: false, ref: attach, onStartShouldSetResponderCapture: onCapture },
    child.props.children,
  );
};
`;

it('Solid forwards ref prop into props instead of calling it with the wrapper instance', async () => {
  const result = portSource(
    'relay-runtime/solid',
    { 'index.tsx': wrapSource },
    PORT_TARGET.solid,
  );
  expect(statusOf(result, 'Wrap')).toBe('ported');
  const { Wrap } = await import(
    /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
  );
  const { keptElement } = await import(
    /* @vite-ignore */ `${result.outDir}/kept-element.ts`
  );
  const { PortedComponent } = await import(
    /* @vite-ignore */ `${result.outDir}/ported-component.ts`
  );

  const seen: { propRef?: unknown; plainPropRef?: unknown } = {};
  class SolidWrapKept extends PortedComponent {
    static forwardsRefProp = true;
    render() {
      seen.propRef = (this.props as { ref?: unknown }).ref;
      return null;
    }
  }
  class SolidPlainKept extends PortedComponent {
    render() {
      seen.plainPropRef = (this.props as { ref?: unknown }).ref;
      return null;
    }
  }

  const relayCalls: unknown[] = [];
  const plainCalls: unknown[] = [];
  const relayRef = (node: unknown) => {
    relayCalls.push(node);
  };
  const plainRef = (node: unknown) => {
    plainCalls.push(node);
  };

  expect(typeof Wrap).toBe('function');
  createRoot(dispose => {
    keptElement(SolidWrapKept)({ ref: relayRef });
    keptElement(SolidPlainKept)({ ref: plainRef });
    dispose();
  });

  expect(seen.propRef).toBe(relayRef);
  expect(relayCalls).toEqual([]);
  expect(seen.plainPropRef).toBeUndefined();
  expect(plainCalls).toHaveLength(1);
  expect(plainCalls[0]).toBeInstanceOf(SolidPlainKept);
});
