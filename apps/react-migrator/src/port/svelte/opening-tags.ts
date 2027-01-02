// How a component or host call writes its opening tag and where its ref and attachments go
import type { JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { isDynamicNativeViewTag } from '../native-views.ts';
import { refValueOf, expressionCode } from '../vue-sfc/template.ts';
import { takeAttributes } from '../vue-sfc/host-refs.ts';
import { isRefAttribute } from '../vue-sfc/template.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import {
  KEY_PROP,
  TAG_KIND,
  hasForwardedRef,
  renderAttributes,
  spreadsName,
  type ITag,
  type ITemplateHost,
} from '../vue-sfc/template.ts';
import { forwardChildData } from './children.ts';
import { lowerSvelteComponentRef } from './component-ref.ts';
import {
  DYNAMIC_ELEMENT,
  HOST_PROPS,
  lazyNativeViewName,
  nativeOpening,
  propBag,
} from './native-opening.ts';
import { spreadsFilteredRest } from './rest-attachments.ts';
import {
  hasClonedRefreshControl,
  renderListRefreshControl,
} from './scroll-renderer.ts';
import {
  carryAttributeDirectives,
  collectForwardedProps,
  type IPropsNeeds,
} from './props.ts';

export const KEY_REFUSAL = 'key outside a list has no Svelte attribute';
const FORWARD_ATTACHMENTS = 'forwardAttachments';
const ATTACHMENTS_PROP = 'attachments';
const COMPONENT_TAG = /^[A-Z]/;

export type INeeds = IPropsNeeds & {
  bridge: Set<string>;
  exportedRefs: Set<string>;
  attachments: string | null;
  childrenReader: string | null;
  hasPendingRegistrySlot: boolean;
  mergedMemoizedRef: string | null;
  snippets: string[];
};

// A caller's attachments arrive among the rest props, and run only on the element that takes them
function attachmentForward(host: ITemplateHost, needs: INeeds): string {
  needs.bridge.add(FORWARD_ATTACHMENTS);
  if (host.restName === null) needs.attachments = ATTACHMENTS_PROP;
  return ` {@attach ${FORWARD_ATTACHMENTS}(() => ${host.restName ?? ATTACHMENTS_PROP})}`;
}

// A forwarded ref arrives directly or merged into the component's own ref box
const carriesForwardedRef = (
  element: JSXElement,
  host: ITemplateHost,
  mergedMemoizedRef: string | null,
): boolean =>
  hasForwardedRef(element, host.refName) ||
  hasForwardedRef(element, host.mergedRef ?? mergedMemoizedRef);

// Forward attachments on components too when `rest` is filtered into another spread object
function taggedForward(
  element: JSXElement,
  name: string,
  host: ITemplateHost,
  needs: INeeds,
): string {
  if (spreadsName(element, host.restName)) return '';
  const forwardsRef = carriesForwardedRef(
    element,
    host,
    needs.mergedMemoizedRef,
  );
  if (
    !forwardsRef &&
    !(COMPONENT_TAG.test(name) && spreadsFilteredRest(element, host))
  )
    return '';
  return attachmentForward(host, needs);
}

function bagForward(
  element: JSXElement,
  host: ITemplateHost,
  needs: INeeds,
): string {
  const isRestSpread = spreadsName(element, host.restName);
  // The bag writes no attachment, so those riding in the rest need their own
  const hasRef = carriesForwardedRef(element, host, needs.mergedMemoizedRef);
  return isRestSpread || hasRef ? attachmentForward(host, needs) : '';
}

// Svelte's own spread on a host tag drops what a handler returns and binds any `on...` key
function bagOpening(
  element: JSXElement,
  name: string,
  host: ITemplateHost,
  needs: INeeds,
): string {
  const hasKey = element.openingElement.attributes.some(
    each =>
      t.isJSXAttribute(each) &&
      t.isJSXIdentifier(each.name, { name: KEY_PROP }),
  );
  if (hasKey) return refuse(KEY_REFUSAL);
  const forward = bagForward(element, host, needs);
  const { code, kept } = propBag(element, host);
  return `${name} p={${code}}${kept}${forward}`;
}

export function nativeBagOpening(
  element: JSXElement,
  view: string | null,
  host: ITemplateHost,
  needs: INeeds,
): { open: string; close: string } {
  needs.bridge.add(HOST_PROPS);
  const opening = nativeOpening(element, view, host);
  const forward = bagForward(element, host, needs);
  return { open: `${opening}${forward}`, close: DYNAMIC_ELEMENT };
}

function dynamicOpening(
  element: JSXElement,
  tagName: string,
  host: ITemplateHost,
) {
  if (
    !host.source ||
    !isDynamicNativeViewTag(
      tagName,
      host.body.scope,
      host.source.file,
      host.source.readFile,
    )
  )
    return null;
  const ref = refValueOf(element);
  const clean = takeAttributes(element, isRefAttribute).rest;
  let refCode = '';
  if (t.isMemberExpression(ref))
    refCode = ` ref={(node: import('@symbiote-native/svelte').IHostInstance | null) => { ${expressionCode(ref)} = node; }}`;
  else if (ref) refCode = ` ref={${expressionCode(ref)}}`;
  host.runtime.add(PORT_RUNTIME.nativeView);
  return {
    open: `NativeView.Dynamic view={${tagName}}${renderAttributes(clean, host)}${refCode}`,
    close: 'NativeView.Dynamic',
  };
}
// Kept apart so `element` stays readable: one branch per component call shape
export function componentOpening(
  element: JSXElement,
  tag: ITag,
  host: ITemplateHost,
  needs: INeeds,
): { open: string; close: string } | null {
  const tagName = 'name' in tag ? tag.name : '';
  const lazyView = lazyNativeViewName(tagName, host.body);
  const dynamic = dynamicOpening(element, tagName, host);
  if (dynamic) return dynamic;
  if (lazyView === 'AndroidDrawerLayout') {
    host.runtime.add(PORT_RUNTIME.drawerLayout);
    return {
      open: `${PORT_RUNTIME.drawerLayout}${renderAttributes(element, host)}`,
      close: PORT_RUNTIME.drawerLayout,
    };
  }
  if (lazyView !== null)
    return nativeBagOpening(element, lazyView, host, needs);
  if (tag.kind !== TAG_KIND.component || tag.isView) return null;
  const hasSpread = element.openingElement.attributes.some(each =>
    t.isJSXSpreadAttribute(each),
  );
  if (hasSpread && !COMPONENT_TAG.test(tag.name)) {
    return {
      open: bagOpening(element, tag.name, host, needs),
      close: tag.name,
    };
  }
  if (hasSpread) collectForwardedProps(element, tag.name, host, needs);
  const hasClone = hasClonedRefreshControl(element);
  if (renderListRefreshControl(element, tag, host, needs.snippets)) {
    needs.refreshAllowsSnippet = true;
  }
  if (hasClone) {
    needs.hasClonedRefreshControl = true;
    needs.refreshRuntime = host.runtime;
  }
  if (COMPONENT_TAG.test(tag.name))
    carryAttributeDirectives(element, tag.name, host);
  const childData = COMPONENT_TAG.test(tag.name)
    ? forwardChildData(element, tag.name, host, needs.snippets)
    : '';
  const { target, propRef } = lowerSvelteComponentRef(
    element,
    tag,
    host,
    name => {
      needs.bridge.add(name);
    },
  );
  const attributes = renderAttributes(target, host);
  const forward = taggedForward(target, tag.name, host, needs);
  return {
    open: `${tag.name}${attributes}${propRef}${forward}${childData}`,
    close: tag.name,
  };
}
