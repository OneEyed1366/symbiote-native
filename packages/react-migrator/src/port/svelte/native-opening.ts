// Native host openings and their prop bags, including lazily resolved RN views
import type { JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, stripExpressionTypes } from '../codegen.ts';
import { CHOSEN_VIEW_ATTRIBUTE } from '../vue-sfc/chosen-views.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { takeAttributes } from '../vue-sfc/host-refs.ts';
import {
  attributeValue,
  expressionCode,
  isRefAttribute,
  type ITemplateHost,
} from '../vue-sfc/template.ts';
import { lazyNativeViewName } from './lazy-native.ts';

export { lazyNativeViewName };
export const HOST_PROPS = 'hostProps';
export const DYNAMIC_ELEMENT = 'svelte:element';

// The element's attributes as one object, in the order JSX wrote them
// A bag writes attributes only, so a ref the component keeps goes beside it as an attachment
export function propBag(
  element: JSXElement,
  host: ITemplateHost,
): { code: string; kept: string } {
  const { rest, taken } = takeAttributes(element, attribute => {
    const value = isRefAttribute(attribute) ? attributeValue(attribute) : null;
    return t.isIdentifier(value) && host.localRefs.has(value.name);
  });
  const kept = taken.map(attribute => {
    const value = attributeValue(attribute);
    return t.isIdentifier(value)
      ? ` ${host.dialect.hostRef(value.name, host)}`
      : '';
  });
  const bag = t.objectExpression(renderProps(rest, host.refName));
  return { code: printCode(stripExpressionTypes(bag)), kept: kept.join('') };
}

// A dynamic tag takes a mixed-case native view name, its props through an attachment
export function nativeOpening(
  element: JSXElement,
  viewName: string | null,
  host: ITemplateHost,
): string {
  // A view picked at run time came as an attribute, which is the tag and no prop
  const { rest, taken } = takeAttributes(
    element,
    each => each.name.name === CHOSEN_VIEW_ATTRIBUTE,
  );
  const [picked] = taken.map(attributeValue);
  const view =
    viewName === null && picked ? expressionCode(picked) : `'${viewName}'`;
  const { code, kept } = propBag(rest, host);
  return `${DYNAMIC_ELEMENT} this={${view}} {@attach ${HOST_PROPS}(${code})}${kept}`;
}
