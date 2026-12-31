// Kept apart so content.ts stays readable: computes the props bags and values `setup` returns
import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import {
  SLOT,
  isDrawn,
  isScopedSlot,
  isSlotBranch,
  isSlotSelect,
  isValue,
} from './content-tree.ts';
import type { IContent, IDrawn } from './content-tree.ts';

export type IRootView = Pick<
  IDrawn,
  'viewName' | 'isHost' | 'isComponent' | 'chosen' | 'ref' | 'element'
>;

export const NATIVE_PROPS = 'nativeProps';
export const ROOT_KEY = 'root';
export const SHOWN = 'isShown';
export const DYNAMIC_COMPONENT_TYPE = 'isDynamicComponentType';

export const providedName = (context: string): string => `provided${context}`;

function viewValue(view: IRootView, refName: string | null): Expression {
  const bag = t.objectExpression(
    renderProps(view.element, view.ref ?? refName),
  );
  if (view.chosen === null) return bag;
  const own = (name: string, value: Expression) =>
    t.objectProperty(t.identifier(name), value);
  const type = own('type', t.identifier(view.chosen));
  return t.objectExpression([
    type,
    own('props', bag),
    own('children', t.arrayExpression([])),
  ]);
}

export function rootScopeValues(
  view: IRootView | null,
  content: IContent,
  refName: string | null,
): (readonly [string, Expression])[] {
  if (view === null) return contentValues(content, refName);
  const bag = [NATIVE_PROPS, viewValue(view, refName)] as const;
  const ref =
    view.ref === null
      ? []
      : [[`${ROOT_KEY}Ref`, t.identifier(view.ref)] as const];
  return [bag, ...ref, ...contentValues(content, refName)];
}

function guardedPropsValue(
  part: IDrawn,
  refName: string | null,
  guards: readonly Expression[],
): Expression {
  const rawProps = viewValue(part, refName);
  if (guards.length === 0) return rawProps;
  const activeGuard = guards
    .map(each => t.cloneNode(each))
    .reduce((left, right) => t.logicalExpression('&&', left, right));
  return t.conditionalExpression(
    activeGuard,
    rawProps,
    t.identifier('undefined'),
  );
}

function drawnPartValues(
  part: IDrawn,
  refName: string | null,
  guards: readonly Expression[],
): (readonly [string, Expression])[] {
  const ownGuard =
    part.condition !== null && !part.isClassTest && !part.isElse
      ? [part.condition]
      : [];
  const nextGuards = [...guards, ...ownGuard];
  const props = [
    `${part.key}Props`,
    guardedPropsValue(part, refName, nextGuards),
  ] as const;
  const shown =
    part.condition === null || part.isClassTest
      ? []
      : [[`${part.key}Shown`, part.condition] as const];
  const ref =
    part.ref === null
      ? []
      : [[`${part.key}Ref`, t.identifier(part.ref)] as const];
  const type = part.isDynamic
    ? [
        [
          `${part.key}Type`,
          Object.assign(t.identifier(part.viewName), {
            extra: { [DYNAMIC_COMPONENT_TYPE]: true },
          }),
        ] as const,
      ]
    : [];
  return [
    props,
    ...type,
    ...shown,
    ...ref,
    ...contentValues(part.content, refName, nextGuards),
  ];
}

function partValues(
  part: IContent['parts'][number],
  refName: string | null,
  guards: readonly Expression[],
): (readonly [string, Expression])[] {
  if (isValue(part)) {
    const shown = t.callExpression(t.identifier(PORT_RUNTIME.shownValue), [
      part.value,
    ]);
    return [[`${part.key}Value`, shown] as const];
  }
  if (isScopedSlot(part)) return [[`${part.key}State`, part.state] as const];
  if (isSlotSelect(part)) return [];
  if (isSlotBranch(part)) {
    const branchValues = (
      children: IContent['parts'],
      branchGuards: readonly Expression[],
    ) =>
      children.flatMap(child =>
        contentValues(
          { isProjected: false, template: null, parts: [child] },
          refName,
          branchGuards,
        ),
      );
    return [
      ...(part.isSetupTest ? [[`${part.key}Shown`, part.test] as const] : []),
      ...branchValues(part.thenParts, guards),
      ...branchValues(part.elseParts, guards),
    ];
  }
  if (part !== SLOT && 'outlet' in part) {
    if (part.isList) return [[`${part.key}Outlets`, part.outlet] as const];
    const own: (readonly [string, Expression])[] = [
      [`${part.key}Outlet`, part.outlet],
    ];
    return part.ref == null
      ? own
      : [...own, [`${part.key}Ref`, t.identifier(part.ref)]];
  }
  if (!isDrawn(part)) return [];
  return drawnPartValues(part, refName, guards);
}

function contentValues(
  content: IContent,
  refName: string | null,
  guards: readonly Expression[] = [],
): (readonly [string, Expression])[] {
  const drawn = content.parts.flatMap(part =>
    partValues(part, refName, guards),
  );
  const { template } = content;
  if (template === null) return drawn;
  const own =
    template.condition === null ? [] : [[SHOWN, template.condition] as const];
  return [
    ...own,
    ...template.provided.map(
      each => [providedName(each.context), each.value] as const,
    ),
    ...drawn,
  ];
}
