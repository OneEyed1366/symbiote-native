import type { Expression } from '@babel/types';
import { refuse } from '../ledger.ts';
import type { IAngularPartition } from './child-partition.ts';
import { propsBinding, recordSpreadInputs } from './forwarded-inputs.ts';
export { propsBinding };
export { lowerBodyRenderHelpers } from '../vue-sfc/markup-locals.ts';
import { ROOT_KEY, providedName, rootScopeValues } from './content-scope.ts';
import type { IRootView } from './content-scope.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';
import { PROJECTED, renderContent } from './content-markup.ts';
import { scopedSlotMember } from './scoped-children.ts';
import { localOutletRefLines, refLines } from './content-refs.ts';
import type { IRefHolder } from './content-refs.ts';
import { projectionLines } from './dynamic-tag.ts';
import {
  SLOT,
  isDrawn,
  isScopedSlot,
  isSlotBranch,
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
export { lowerAngularChildrenLocals } from './children-locals.ts';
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
export const usesMappedChildren = ({ parts }: IContent): boolean =>
  parts.some(
    each =>
      (each !== SLOT && 'outlet' in each && each.hasListChild === true) ||
      partContents(each).some(usesMappedChildren),
  );

export const usesValues = (content: IContent): boolean =>
  usesMappedChildren(content) ||
  content.parts.some(
    each => isValue(each) || partContents(each).some(usesValues),
  );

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

export function hasSharedProjection(content: IContent): boolean {
  return content.template === null && projectionsIn(content) > 1;
}

export function contentMarkup(
  content: IContent,
  requiredInputs: readonly string[] = [],
  projection = PROJECTED,
  contentMember = 'content',
): string {
  return renderContent(content, {
    requiredInputs,
    projection,
    contentMember,
    hasGuard: false,
  });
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
function destroyLines(
  holders: readonly IRefHolder[],
  hasMappedChildren: boolean,
): string[] {
  const destroy = holders.flatMap(each => {
    if (each.isDynamic)
      return [`    this.handOver(this.scope.${each.key}Ref(), null);`];
    return each.isComponent && each.chosen === null
      ? [`    this.${each.key} = undefined;`]
      : [];
  });
  if (hasMappedChildren) destroy.push('    this.clearMappedViews();');
  return destroy.length === 0
    ? []
    : ['  ngOnDestroy(): void {', ...destroy, '  }'];
}

const localOutletRefKeys = (content: IContent): string[] =>
  content.parts.flatMap(part => [
    ...(part !== SLOT && 'outlet' in part && part.ref != null
      ? [part.key]
      : []),
    ...partContents(part).flatMap(localOutletRefKeys),
  ]);

function rootRefLines(root: IRoot): string[] {
  const holders = refsIn(root);
  // A chosen view swaps its node with the choice, so the refs are handed it again after each check
  const chosen = holders.filter(
    each => each.chosen !== null || each.isDynamic || each.isComponent,
  );
  const projected = drawnIn(root.content, part =>
    hasDynamicContent(part) ? [part.key] : [],
  );
  const hasMappedChildren = usesMappedChildren(root.content);
  const sync = [
    ...(hasMappedChildren ? ['    this.pruneMappedViews();'] : []),
    ...chosen.map(({ key }) => `    this.${key}Sync();`),
    ...localOutletRefKeys(root.content).map(key => `    this.${key}Sync();`),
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
  return [
    ...projected.flatMap(projectionLines),
    ...holders.flatMap(refLines),
    ...localOutletRefKeys(root.content).flatMap(localOutletRefLines),
    ...check,
    ...destroyLines(holders, hasMappedChildren),
  ];
}

function mappedProjectionLines(): string[] {
  return [
    `  @ViewChildren('mappedContent') mappedTemplates?: import('@angular/core').QueryList<TemplateRef<unknown>>;`,
    `  private readonly mappedViews = new Map<TemplateRef<unknown>, { view: ReturnType<TemplateRef<unknown>['createEmbeddedView']>; nodes: NgComponentOutlet['ngComponentOutletContent'] }>();`,
    '  readonly mappedValues = shownValue;',
    `  mappedContentFor(template: TemplateRef<unknown>): NgComponentOutlet['ngComponentOutletContent'] {`,
    '    let entry = this.mappedViews.get(template);',
    '    if (!entry) {',
    '      const view = template.createEmbeddedView({});',
    '      view.detectChanges();',
    '      entry = { view, nodes: [view.rootNodes] };',
    '      this.mappedViews.set(template, entry);',
    '    } else entry.view.detectChanges();',
    '    return entry.nodes;',
    '  }',
    '  private pruneMappedViews(): void {',
    '    const current = new Set(this.mappedTemplates?.toArray() ?? []);',
    '    for (const [template, entry] of this.mappedViews) {',
    '      if (current.has(template)) continue;',
    '      entry.view.destroy();',
    '      this.mappedViews.delete(template);',
    '    }',
    '  }',
    '  private clearMappedViews(): void {',
    '    for (const entry of this.mappedViews.values()) entry.view.destroy();',
    '    this.mappedViews.clear();',
    '  }',
  ];
}

export function contentClassLines(
  owner: string,
  root: IRoot,
  contentMember = 'content',
) {
  const refs = [
    ...(usesMappedChildren(root.content) ? mappedProjectionLines() : []),
    ...rootRefLines(root),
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
  const hasLocalRefs = localOutletRefKeys(root.content).length > 0;
  const hostRead =
    refs.length > 0 || hasLocalRefs
      ? [...tagRead, ANGULAR_API.hostInstance]
      : [];
  const needsViewChild =
    refs.length > 0 || hasDynamicProjection || hasLocalRefs;
  const queries: IAngularApi[] = needsViewChild
    ? [ANGULAR_API.viewChild, ...hostRead]
    : [];
  if (usesMappedChildren(root.content))
    queries.push(ANGULAR_API.viewChildren, ANGULAR_API.templateRef);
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
