// What a native root holds inside itself, and how an Angular class renders and provides it
import type { Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { soleChild } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { TAG_KIND, spreadsName } from '../vue-sfc/template.ts';
import type { ITag } from '../vue-sfc/template.ts';
import { providerValue } from '../vue-tsx/component.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';

type IProvided = { context: string; value: Expression };

export type IContent = {
  // `<ng-content />`, whose children Angular creates along with the app's view
  isProjected: boolean;
  // The app's `<ng-template>`, created late: under a condition, or below a Provider
  template: { condition: Expression | null; provided: IProvided[] } | null;
};

type IContentSource = { props: IProps; tagOf: (name: JSXElement['openingElement']['name']) => ITag };
type IChild = JSXElement['children'][number];

const NO_RULE = 'JSX children in a native view: no rule yet';
const SHOWN = 'isShown';
const PROJECTED = '<ng-content />';
const OUTLET = '<ng-container [ngTemplateOutlet]="content ?? null" />';
export const ANGULAR_TEMPLATE_NOTE = 'the app wraps the children in `<ng-template>`';

const providedName = (context: string): string => `provided${context}`;

function isSlot(child: IChild | null, childrenName: string | null): boolean {
  if (childrenName === null || !t.isJSXExpressionContainer(child)) return false;
  return t.isIdentifier(child.expression, { name: childrenName });
}

// `{test ? <X /> : null}` as its test and element, a plain element as itself
function guardedElement(child: IChild) {
  if (t.isJSXElement(child)) return { condition: null, element: child };
  const held = t.isJSXExpressionContainer(child) ? child.expression : null;
  const isGuard = t.isConditionalExpression(held) && t.isNullLiteral(held.alternate);
  if (!isGuard || !t.isJSXElement(held.consequent)) return refuse(NO_RULE);
  return { condition: held.test, element: held.consequent };
}

// Providers nested one in the next, down to the `{children}` they all hold
function providedChain(element: JSXElement, source: IContentSource): IProvided[] {
  const tag = source.tagOf(element.openingElement.name);
  if (tag.kind !== TAG_KIND.provider) return refuse(NO_RULE);
  const own = { context: tag.context, value: providerValue(element) };
  const inner = soleChild(element);
  if (isSlot(inner, source.props.childrenName)) return [own];
  return t.isJSXElement(inner) ? [own, ...providedChain(inner, source)] : refuse(NO_RULE);
}

export function contentOf(element: JSXElement, source: IContentSource): IContent {
  const { props } = source;
  const only = soleChild(element);
  if (isSlot(only, props.childrenName)) return { isProjected: true, template: null };
  if (only === null) {
    if (element.children.some((each) => !t.isJSXText(each) || each.value.trim() !== '')) refuse(NO_RULE);
    return { isProjected: props.childrenName === null && spreadsName(element, props.restName), template: null };
  }
  const guarded = guardedElement(only);
  const provided = providedChain(guarded.element, source);
  const contexts = new Set(provided.map((each) => each.context));
  if (contexts.size < provided.length) refuse('one context provided twice');
  return { isProjected: false, template: { condition: guarded.condition, provided } };
}

// What `setup` computes for the template and the providers, under the names they read
export function contentValues({ template }: IContent): (readonly [string, Expression])[] {
  if (template === null) return [];
  const shown = template.condition === null ? [] : [[SHOWN, template.condition] as const];
  return [...shown, ...template.provided.map((each) => [providedName(each.context), each.value] as const)];
}

export function contentMarkup({ isProjected, template }: IContent): string {
  if (template === null) return isProjected ? PROJECTED : '';
  return template.condition === null ? OUTLET : `@if (scope.${SHOWN}()) { ${OUTLET} }`;
}

// `scope` is read inside `computed`: it exists only once the class has run `setup`
function providerLine(owner: string, context: string): string {
  const value = `self.scope.${providedName(context)}()`;
  const body = `const self = inject(forwardRef(() => ${owner})); return computed(() => ${value});`;
  return `    ${context}.provide(() => { ${body} }),`;
}

// The lines a class takes for its content: in `imports`, in the decorator, and as members
export function contentClassLines(owner: string, { template }: IContent) {
  if (template === null) return { imports: [], decorator: [], members: [] };
  const lines = template.provided.map((each) => providerLine(owner, each.context));
  return {
    imports: ['NgTemplateOutlet'],
    decorator: lines.length === 0 ? [] : ['  providers: [', ...lines, '  ],'],
    members: ['  @ContentChild(TemplateRef) content?: TemplateRef<unknown>;'],
  };
}

export function contentApis({ template }: IContent): IAngularApi[] {
  if (template === null) return [];
  const injection = template.provided.length === 0 ? [] : [ANGULAR_API.inject, ANGULAR_API.forwardRef];
  return [ANGULAR_API.contentChild, ANGULAR_API.templateRef, ANGULAR_API.templateOutlet, ...injection];
}
