import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import type { IAngularPartition } from './child-partition.ts';
import { propsBinding, recordSpreadInputs } from './forwarded-inputs.ts';
export { propsBinding };
export { lowerBodyRenderHelpers } from '../vue-sfc/markup-locals.ts';
import {
  ROOT_KEY,
  SHOWN,
  providedName,
  rootScopeValues,
} from './content-scope.ts';
import type { IRootView } from './content-scope.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';
import { escapedTemplateText } from './static-text.ts';
import { scopedSlotMarkup, scopedSlotMember } from './scoped-children.ts';
import { refLines } from './content-refs.ts';
import type { IRefHolder } from './content-refs.ts';
import { dynamicMarkup, projectionLines } from './dynamic-tag.ts';
import {
  CHOSEN_OUTLET,
  SLOT,
  isDrawn,
  isScopedSlot,
  isSlotBranch,
  isSlotSelect,
  isValue,
  viewKindOf,
} from './content-tree.ts';
import type { IContent, IDrawn, IPart, IScopedSlot } from './content-tree.ts';
import {
  contentOf as elementTree,
  fragmentContent as fragmentTree,
} from './content-tree.ts';
import { projectChildren, projectRest } from './content-rest.ts';
export { inlineScopedChildren } from './scoped-children.ts';
export { extractAngularChildPartition } from './child-partition.ts';
export type { IAngularPartition } from './child-partition.ts';
export {
  DYNAMIC_COMPONENT_TYPE,
  NATIVE_PROPS,
  ROOT_KEY,
} from './content-scope.ts';
export {
  isDynamicPropTag,
  usesLocalComponent,
  viewKindOf,
  viewNameOf,
} from './content-tree.ts';
export type { IContent } from './content-tree.ts';

export function fragmentContent(
  ...args: Parameters<typeof fragmentTree>
): IContent {
  const content = fragmentTree(...args);
  const { restName, childrenName } = args[1].props;
  if (restName && childrenName === null) projectChildren(content, restName);
  return content;
}

export function contentOf(...args: Parameters<typeof elementTree>): IContent {
  const [element, source] = args;
  const content = elementTree(element, source);
  const { restName, childrenName } = source.props;
  if (restName && childrenName === null) {
    const tag = source.tagOf(element.openingElement.name);
    if (viewKindOf(tag, content).isComponent)
      projectRest(element, content, restName);
    projectChildren(content, restName);
  }
  return content;
}

const PROJECTED = '<ng-content />';
const PROJECTED_REF = 'projectedContent';
export const PROJECTED_TEMPLATE = `<ng-template #${PROJECTED_REF}>${PROJECTED}</ng-template>`;
export const PROJECTED_OUTLET = `<ng-container [ngTemplateOutlet]="${PROJECTED_REF}" />`;

export function templateMemberName(inputNames: readonly string[]): string {
  if (!inputNames.includes('content')) return 'content';
  let candidate = 'contentTemplate';
  let i = 1;
  while (inputNames.includes(candidate)) candidate = `contentTemplate${i++}`;
  return candidate;
}
export const ANGULAR_TEMPLATE_NOTE =
  'the app wraps the children in `<ng-template>`';

const partContents = (part: IPart): IContent[] => {
  if (isDrawn(part)) return [part.content];
  if (isSlotBranch(part)) {
    return [
      {
        isProjected: false,
        template: null,
        parts: [...part.thenParts, ...part.elseParts],
      },
    ];
  }
  return [];
};

// Where the class puts `<ng-content />`: Angular projects into one place only
export function projectionsIn({ isProjected, parts }: IContent): number {
  const drawn = parts.map(each => {
    const nested = partContents(each);
    if (nested.length > 0)
      return nested.reduce((sum, c) => sum + projectionsIn(c), 0);
    return Number(each === SLOT || isScopedSlot(each));
  });
  return Number(isProjected) + drawn.reduce((sum, each) => sum + each, 0);
}

const scopedSlotsIn = (content: IContent): IScopedSlot[] => [
  ...content.parts.filter(isScopedSlot),
  ...drawnIn(content, part => scopedSlotsIn(part.content)),
];

// Whether a host primitive such as `<view>` is written inside, which the class has to import
export function usesHostElements({ parts }: IContent): boolean {
  return parts.some(
    each =>
      (isDrawn(each) && each.isHost) ||
      partContents(each).some(usesHostElements),
  );
}

// Whether a name is drawn by an outlet below, which the class imports and its setup feeds
export const usesValues = ({ parts }: IContent): boolean =>
  parts.some(each => isValue(each) || partContents(each).some(usesValues));

// Whether a view below is written with the directive that sets its props
export const usesHostProps = (content: IContent): boolean =>
  drawnIn(content, part => {
    const tag = part.element.openingElement.name;
    return part.isComponent || part.chosen !== null || tag.extra?.requiresReader
      ? []
      : [part.key];
  }).length > 0;

// Whether a view below is drawn by the outlet of a view picked at run time
export const usesChosen = (content: IContent): boolean =>
  drawnIn(content, part => (part.chosen === null ? [] : [part.key])).length > 0;

// What the component draws: a component that draws nothing has none, a fragment has no view
export type IRoot = {
  view: IRootView | null;
  content: IContent;
  partition?: IAngularPartition | null;
};

export const rootValues = (
  { view, content }: IRoot,
  refName: string | null,
): (readonly [string, Expression])[] => rootScopeValues(view, content, refName);

export function recordSpreadRequired(
  root: IRoot,
  ownerRequired: readonly string[],
  destructured: ReadonlySet<string>,
  resolveTarget?: (
    element: Parameters<typeof recordSpreadInputs>[0][number],
  ) => ReadonlySet<string> | null,
): void {
  const rootEl =
    root.view?.isComponent && root.view.chosen === null
      ? [root.view.element]
      : [];
  const childEls = drawnIn(root.content, part =>
    part.isComponent && !part.isDynamic && part.chosen === null
      ? [part.element]
      : [],
  );
  recordSpreadInputs(
    [...rootEl, ...childEls],
    ownerRequired,
    destructured,
    resolveTarget,
  );
}

// Left out while the value draws nothing, as the outlet keeps what it drew last
function valueMarkup(key: string): string {
  const element = `<${CHOSEN_OUTLET} [node]="shown.node" />`;
  const template = '<ng-container [ngTemplateOutlet]="shown.template" />';
  const branches = `@if (shown.node) { ${element} } @else if (shown.template) { ${template} } @else {{{ shown.text }}}`;
  return `@for (shown of scope.${key}Value(); track shown.key) { ${branches} }`;
}

function partMarkup(
  part: IPart,
  requiredInputs: readonly string[],
  projection: string,
  contentMember: string,
): string {
  if (part === SLOT) return projection;
  if (isScopedSlot(part))
    return scopedSlotMarkup(part.key, projection, contentMember);
  if (isSlotSelect(part)) return `<ng-content select="${part.selector}" />`;
  if (isSlotBranch(part)) {
    const thenHtml = part.thenParts
      .map(each => partMarkup(each, requiredInputs, projection, contentMember))
      .join('');
    const elseHtml = part.elseParts
      .map(each => partMarkup(each, requiredInputs, projection, contentMember))
      .join('');
    return `@if (${printCode(part.test)}) { ${thenHtml} } @else { ${elseHtml} }`;
  }
  if (isValue(part)) return valueMarkup(part.key);
  if ('outlet' in part) {
    const outlet =
      '<ng-container [ngComponentOutlet]="local.type" [ngComponentOutletInputs]="local.inputs" />';
    return `@if (scope.${part.key}Outlet(); as local) { ${outlet} }`;
  }
  if (part.isDynamic)
    return dynamicMarkup(
      part,
      contentMarkup(part.content, requiredInputs, projection, contentMember),
    );
  const reference = part.ref === null ? '' : `#${part.key} `;
  const bag = `scope.${part.key}Props()`;
  const opening = part.element.openingElement;
  const hasSpread = opening.attributes.some(attr =>
    t.isJSXSpreadAttribute(attr),
  );
  const bindings = opening.name.extra?.requiresReader
    ? opening.attributes
        .map(attr => {
          if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name))
            return refuse('static child needs named inputs');
          const key = attr.name.name;
          return `[${key}]="${bag}.${key}"`;
        })
        .join(' ')
    : propsBinding(part, bag, hasSpread ? requiredInputs : []);
  const props = `${reference}${bindings}`;
  const element = `<${part.viewName} ${props}>${contentMarkup(part.content, requiredInputs, projection, contentMember)}</${part.viewName}>`;
  if (part.condition === null) return element;
  const test = part.isClassTest
    ? printCode(part.condition)
    : `scope.${part.key}Shown()`;
  return `@if (${test}) { ${element} }`;
}

export function hasSharedProjection(content: IContent): boolean {
  return content.template === null && projectionsIn(content) > 1;
}

export function contentMarkup(
  content: IContent,
  requiredInputs: readonly string[] = [],
  projection = PROJECTED,
  contentMember = 'content',
): string {
  const { isProjected, template, parts, text } = content;
  const outlet = `<ng-container [ngTemplateOutlet]="${contentMember} ?? null" />`;
  const slot =
    template !== null &&
    template.condition === null &&
    template.provided.length > 0
      ? outlet
      : projection;
  if (text !== undefined) return escapedTemplateText(text);
  if (parts.length > 0) {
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
        if (!isPair)
          return partMarkup(part, requiredInputs, slot, contentMember);
        const thenEl = partMarkup(
          { ...part, condition: null },
          requiredInputs,
          slot,
          contentMember,
        );
        const elseEl = partMarkup(
          { ...next, condition: null },
          requiredInputs,
          slot,
          contentMember,
        );
        return `@if (scope.${part.key}Shown()) { ${thenEl} } @else { ${elseEl} }`;
      })
      .join('');
  }
  if (template === null) return isProjected ? slot : '';
  return template.condition === null
    ? outlet
    : `@if (scope.${SHOWN}()) { ${outlet} }`;
}

const REST_NOTE =
  'children in the rest props are not drawn by a view chosen at run time';

const templatesIn = (
  content: IContent,
): NonNullable<IContent['template']>[] => [
  ...(content.template === null ? [] : [content.template]),
  ...drawnIn(content, part => templatesIn(part.content)),
];

// What the ledger says about the children of the root and of the views below it
export function contentNotes({ content }: IRoot): string[] {
  const contents = [content, ...drawnIn(content, part => [part.content])];
  const hasDroppedRest = contents.some(
    each => each.isFromRest === true && !each.isProjected,
  );
  const template =
    templatesIn(content).length === 0 ? [] : [ANGULAR_TEMPLATE_NOTE];
  return hasDroppedRest ? [...template, REST_NOTE] : template;
}

// `scope` is read inside `computed`: it exists only once the class has run `setup`
function providerLine(owner: string, context: string): string {
  const value = `self.scope.${providedName(context)}()`;
  const body = `const self = inject(forwardRef(() => ${owner})); return computed(() => ${value});`;
  return `    ${context}.provide(() => { ${body} }),`;
}

// What `pick` takes from each view drawn below, every one before the views it holds
export const drawnIn = <T>(
  { parts }: IContent,
  pick: (part: IDrawn) => T[],
): T[] =>
  parts.flatMap(each => {
    if (isDrawn(each)) return [...pick(each), ...drawnIn(each.content, pick)];
    return partContents(each).flatMap(nested => drawnIn(nested, pick));
  });

// The views that hand what they are to a function or a box, which the class reads by query
const refsIn = ({ view, content }: IRoot): IRefHolder[] => {
  const own = view?.ref ? [{ ...view, key: ROOT_KEY }] : [];
  return [
    ...own,
    ...drawnIn(content, part => (part.ref === null ? [] : [part])),
  ];
};

// The classes of the ported components a template draws, which its class has to import
const componentsIn = (content: IContent): string[] =>
  drawnIn(content, part =>
    part.isComponent && !part.isDynamic ? [part.viewName] : [],
  );

function rootTemplateOf(root: IRoot): IContent['template'] {
  const templates = templatesIn(root.content);
  if (templates.length > 1)
    refuse('multiple conditional or provided templates: no rule yet');
  const [template = null] = templates;
  const isRootProvider =
    template !== null &&
    root.content.template === template &&
    template.condition === null &&
    template.provided.length > 0;
  if (template !== null && projectionsIn(root.content) > 0 && !isRootProvider)
    refuse('mixed projected and conditional children: no rule yet');
  return template;
}

const hasDynamicContent = (part: IDrawn): boolean =>
  part.isDynamic &&
  (part.content.isProjected ||
    part.content.parts.length > 0 ||
    part.content.text !== undefined);

// The lines a class takes for its content: in `imports`, in the decorator, and as members
function destroyLines(holders: readonly IRefHolder[]): string[] {
  const destroy = holders.flatMap(each => {
    if (each.isDynamic)
      return [`    this.handOver(this.scope.${each.key}Ref(), null);`];
    return each.isComponent && each.chosen === null
      ? [`    this.${each.key} = undefined;`]
      : [];
  });
  return destroy.length === 0
    ? []
    : ['  ngOnDestroy(): void {', ...destroy, '  }'];
}

export function contentClassLines(
  owner: string,
  root: IRoot,
  contentMember = 'content',
) {
  const holders = refsIn(root);
  // A chosen view swaps its node with the choice, so the refs are handed it again after each check
  const chosen = holders.filter(
    each => each.chosen !== null || each.isDynamic || each.isComponent,
  );
  const projected = drawnIn(root.content, part =>
    hasDynamicContent(part) ? [part.key] : [],
  );
  const sync = [
    ...chosen.map(({ key }) => `    this.${key}Sync();`),
    ...projected.map(key => `    this.${key}View?.detectChanges();`),
  ];
  const check =
    sync.length === 0
      ? []
      : [
          '  override ngAfterViewChecked(): void {',
          '    super.ngAfterViewChecked();',
          ...sync,
          '  }',
        ];
  const refs = [
    ...projected.flatMap(projectionLines),
    ...holders.flatMap(refLines),
    ...check,
    ...destroyLines(holders),
  ];
  const components = componentsIn(root.content);
  const slotQueries =
    root.partition?.slots.map(
      slot => `  readonly ${slot.query} = contentChild(${slot.component});`,
    ) ?? [];
  const template = rootTemplateOf(root);
  const scoped = scopedSlotsIn(root.content);
  if (scoped.length > 1) refuse('multiple scoped children slots: no rule yet');
  if (scoped.length === 1 && template !== null)
    refuse(
      'scoped children inside a conditional or provided template: no rule yet',
    );
  if (scoped.length === 1) {
    return {
      imports: ['NgTemplateOutlet', ...components],
      decorator: [],
      members: [
        scopedSlotMember(owner, scoped[0].key, contentMember),
        ...slotQueries,
        ...refs,
      ],
    };
  }
  if (template === null)
    return {
      imports: components,
      decorator: [],
      members: [...slotQueries, ...refs],
    };
  const lines = template.provided.map(each =>
    providerLine(owner, each.context),
  );
  return {
    imports: ['NgTemplateOutlet', ...components],
    decorator: lines.length === 0 ? [] : ['  providers: [', ...lines, '  ],'],
    members: [
      `  @ContentChild(TemplateRef) ${contentMember}?: TemplateRef<unknown>;`,
      ...slotQueries,
      ...refs,
    ],
  };
}

export function contentApis(root: IRoot): IAngularApi[] {
  const [template = null] = templatesIn(root.content);
  const refs = refsIn(root);
  const hasTag = refs.some(part => !part.isComponent && part.chosen === null);
  const hasChosen = refs.some(part => part.chosen !== null);
  const hasDynamicProjection =
    drawnIn(root.content, part => (hasDynamicContent(part) ? [part.key] : []))
      .length > 0;
  const tagRead = hasTag ? [ANGULAR_API.elementRef] : [];
  const hostRead =
    refs.length > 0 ? [...tagRead, ANGULAR_API.hostInstance] : [];
  const queries =
    refs.length === 0 && !hasDynamicProjection
      ? []
      : [ANGULAR_API.viewChild, ...hostRead];
  const dynamic = hasDynamicProjection
    ? [ANGULAR_API.inject, ANGULAR_API.destroyRef, ANGULAR_API.templateRef]
    : [];
  const hasScopedSlot = scopedSlotsIn(root.content).length > 0;
  const scopedApis = hasScopedSlot
    ? [
        ANGULAR_API.contentChild,
        ANGULAR_API.templateRef,
        ANGULAR_API.templateOutlet,
      ]
    : [];
  const slotApis = root.partition ? [ANGULAR_API.contentChildSignal] : [];
  if (template === null)
    return [...new Set([...queries, ...dynamic, ...scopedApis, ...slotApis])];
  const injection =
    template.provided.length === 0
      ? []
      : [ANGULAR_API.inject, ANGULAR_API.forwardRef];
  return [
    ...new Set([
      ANGULAR_API.contentChild,
      ANGULAR_API.templateRef,
      ANGULAR_API.templateOutlet,
      ...injection,
      ...queries,
      ...dynamic,
      ...slotApis,
    ]),
  ];
}
