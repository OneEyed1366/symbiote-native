import { parseExpression } from '@babel/parser';
import type { Identifier, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { renderProps } from './factory.ts';

export function nestedElementProps(
  element: JSXElement,
  input: {
    forwardedRef: string | null;
    localRef: string | null;
    nativeRefs: ReadonlySet<string>;
    onAssign: Identifier | null;
  },
) {
  const { forwardedRef, localRef, nativeRefs, onAssign } = input;
  if (!localRef) return renderProps(element, forwardedRef);
  const isNative = nativeRefs.has(localRef);
  const stored = isNative ? 'hostInstance(value) ?? null' : 'value';
  const param = isNative ? '(value: unknown)' : 'value';
  const assign = `${localRef}.current = ${stored};`;
  const call = onAssign ? ` ${onAssign.name}();` : '';
  const refFn = parseExpression(`${param} => { ${assign}${call} }`, {
    plugins: ['typescript'],
  });
  const withoutRef = t.cloneNode(element, true);
  withoutRef.openingElement.attributes =
    element.openingElement.attributes.filter(
      attr =>
        !(
          t.isJSXAttribute(attr) &&
          t.isJSXIdentifier(attr.name, { name: 'ref' })
        ),
    );
  return [
    ...renderProps(withoutRef, forwardedRef),
    t.objectProperty(t.identifier('ref'), refFn),
  ];
}
