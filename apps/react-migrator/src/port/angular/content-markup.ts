// Kept apart so content.ts stays readable: turns a content tree into Angular template markup
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { propsBinding } from './forwarded-inputs.ts';
import { SHOWN } from './content-scope.ts';
import { escapedTemplateText } from './static-text.ts';
import { scopedSlotMarkup } from './scoped-children.ts';
import { dynamicMarkup } from './dynamic-tag.ts';
import {
  CHOSEN_OUTLET,
  SLOT,
  isDrawn,
  isScopedSlot,
  isSlotBranch,
  isSlotSelect,
  isValue,
} from './content-tree.ts';
import type { IContent, IDrawn, IPart } from './content-tree.ts';

export const PROJECTED = '<ng-content />';

export type IMarkupOptions = {
  requiredInputs: readonly string[];
  projection: string;
  contentMember: string;
  hasGuard: boolean;
  boundBag?: string | null;
};

const isOwnGuarded = (part: IDrawn): boolean =>
  part.condition !== null && !part.isClassTest && !part.isElse;

// Left out while the value draws nothing, as the outlet keeps what it drew last
function valueMarkup(key: string): string {
  const element = `<${CHOSEN_OUTLET} [node]="shown.node" />`;
  const template = '<ng-container [ngTemplateOutlet]="shown.template" />';
  const branches = `@if (shown.node) { ${element} } @else if (shown.template) { ${template} } @else {{{ shown.text }}}`;
  return `@for (shown of scope.${key}Value(); track shown.key) { ${branches} }`;
}

function drawnBindings(
  part: IDrawn,
  bag: string,
  requiredInputs: readonly string[],
): string {
  const opening = part.element.openingElement;
  if (opening.name.extra?.requiresReader) {
    return opening.attributes
      .map(attr => {
        if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name))
          return refuse('static child needs named inputs');
        return `[${attr.name.name}]="${bag}.${attr.name.name}"`;
      })
      .join(' ');
  }
  const hasSpread = opening.attributes.some(attr =>
    t.isJSXSpreadAttribute(attr),
  );
  return propsBinding(part, bag, hasSpread ? requiredInputs : []);
}

function wrapDrawn(part: IDrawn, element: string, needsAlias: boolean): string {
  if (needsAlias) {
    const guarded = `@if (scope.${part.key}Props(); as ${part.key}Props) { ${element} }`;
    return part.condition !== null && part.isClassTest
      ? `@if (${printCode(part.condition)}) { ${guarded} }`
      : guarded;
  }
  if (part.condition === null) return element;
  const test = part.isClassTest
    ? printCode(part.condition)
    : `scope.${part.key}Shown()`;
  return `@if (${test}) { ${element} }`;
}

function drawnMarkup(part: IDrawn, opts: IMarkupOptions): string {
  const nextGuard = opts.hasGuard || isOwnGuarded(part);
  const children = renderContent(part.content, {
    ...opts,
    hasGuard: nextGuard,
    boundBag: null,
  });
  if (part.isDynamic) return dynamicMarkup(part, children);
  const needsAlias = (opts.boundBag ?? null) === null && nextGuard;
  const bag =
    opts.boundBag ??
    (needsAlias ? `${part.key}Props` : `scope.${part.key}Props()`);
  const reference = part.ref === null ? '' : `#${part.key} `;
  const props = `${reference}${drawnBindings(part, bag, opts.requiredInputs)}`;
  const element = `<${part.viewName} ${props}>${children}</${part.viewName}>`;
  return wrapDrawn(part, element, needsAlias);
}

function branchMarkup(
  part: Extract<IPart, { thenParts: IPart[]; elseParts: IPart[] }>,
  opts: IMarkupOptions,
): string {
  const render = (items: IPart[]) =>
    items.map(each => partMarkup(each, opts)).join('');
  const test = part.isSetupTest
    ? `scope.${part.key}Shown()`
    : printCode(part.test);
  return `@if (${test}) { ${render(part.thenParts)} } @else { ${render(part.elseParts)} }`;
}

function partMarkup(part: IPart, opts: IMarkupOptions): string {
  if (part === SLOT) return opts.projection;
  if (isScopedSlot(part))
    return scopedSlotMarkup(part.key, opts.projection, opts.contentMember);
  if (isSlotSelect(part)) return `<ng-content select="${part.selector}" />`;
  if (isSlotBranch(part)) return branchMarkup(part, opts);
  if (isValue(part)) return valueMarkup(part.key);
  if ('outlet' in part) {
    if (part.isList) {
      const content = part.hasListChild
        ? `<ng-template #mappedContent>@for (shown of mappedValues(local.children); track shown.key) { @if (shown.node) { <symbiote-descriptor-outlet [node]="shown.node" /> } @else if (shown.template) { <ng-container [ngTemplateOutlet]="shown.template" /> } @else {{{ shown.text }}} }</ng-template>`
        : '';
      const projection = part.hasListChild
        ? ' [ngComponentOutletContent]="mappedContentFor(mappedContent)"'
        : '';
      const loop = `${content}<ng-container [ngComponentOutlet]="local.type" [ngComponentOutletInputs]="local.inputs"${projection} />`;
      return `@for (local of scope.${part.key}Outlets(); track $index) { ${loop} }`;
    }
    const reference = (part.ref ?? null) === null ? '' : ` #${part.key}`;
    const outlet = `<ng-container${reference} [ngComponentOutlet]="local.type" [ngComponentOutletInputs]="local.inputs" />`;
    return `@if (scope.${part.key}Outlet(); as local) { ${outlet} }`;
  }
  return drawnMarkup(part, opts);
}

function pairMarkup(part: IDrawn, next: IDrawn, opts: IMarkupOptions): string {
  const ownGuard = isOwnGuarded(part);
  const thenEl = partMarkup(
    { ...part, condition: null },
    {
      ...opts,
      hasGuard: opts.hasGuard || ownGuard,
      boundBag: ownGuard ? `${part.key}Props` : null,
    },
  );
  const elseEl = partMarkup(
    { ...next, condition: null },
    { ...opts, boundBag: null },
  );
  const test = ownGuard
    ? `scope.${part.key}Props(); as ${part.key}Props`
    : `scope.${part.key}Shown()`;
  return `@if (${test}) { ${thenEl} } @else { ${elseEl} }`;
}

export function renderContent(content: IContent, opts: IMarkupOptions): string {
  const { isProjected, template, parts, text } = content;
  const outlet = `<ng-container [ngTemplateOutlet]="${opts.contentMember} ?? null" />`;
  const isRootProvider =
    template !== null &&
    template.condition === null &&
    template.provided.length > 0;
  const slot = isRootProvider ? outlet : opts.projection;
  if (text !== undefined) return escapedTemplateText(text);
  if (parts.length > 0) {
    const childOpts = { ...opts, projection: slot, boundBag: null };
    return parts
      .map((part, i) => {
        if (isDrawn(part) && part.isElse) return '';
        const next = parts[i + 1];
        const isPair =
          isDrawn(part) &&
          part.condition !== null &&
          next !== undefined &&
          isDrawn(next) &&
          next.isElse;
        return isPair
          ? pairMarkup(part, next, childOpts)
          : partMarkup(part, childOpts);
      })
      .join('');
  }
  if (template === null) return isProjected ? slot : '';
  return template.condition === null
    ? outlet
    : `@if (scope.${SHOWN}()) { ${outlet} }`;
}
