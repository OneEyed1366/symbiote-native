// Kept apart from `kept-classes.ts` so element lowering stays separate from class rebasing
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  JSXElement,
  Program,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import type { IKeptPort } from './class-components.ts';
import { refuse } from './ledger.ts';
import {
  NAMESPACE,
  PROPS,
  containsJsx,
  isComponentName,
} from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { PORT_RUNTIME, VUE_API } from './vue-sfc/runtime-names.ts';
import type { IPortRuntime, IVueApi } from './vue-sfc/runtime-names.ts';
import {
  KEY_PROP,
  TAG_KIND,
  attributeValue,
  isHostTag,
} from './vue-sfc/template-attributes.ts';
import type { ITag } from './vue-sfc/template-attributes.ts';
import { keepBareImport } from './native-views.ts';

export type IKeptRun = {
  file: string;
  readFile: IReadFile;
  portKept?: IKeptPort;
  program: NodePath<Program>;
  target: IPortTarget;
  react: IReactBindings;
  runtime: Set<IPortRuntime>;
  moduleApis: Set<IVueApi>;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
};

// What an element draws and the props it takes, its children aside
export function elementOf(
  { openingElement }: JSXElement,
  { tagOf }: Pick<IKeptRun, 'tagOf'>,
  memberType?: Expression,
) {
  const { name, attributes } = openingElement;
  let type = memberType;
  if (!type) {
    if (!t.isJSXIdentifier(name))
      return refuse(
        'a kept render draws a context or a member tag: no rule yet',
      );
    const tag = tagOf(name);
    if (tag.kind === TAG_KIND.provider)
      return refuse(
        'a kept render draws a context or a member tag: no rule yet',
      );
    const viewName = tag.kind === TAG_KIND.native ? tag.viewName : tag.name;
    const isChosenView = tag.kind === TAG_KIND.component && tag.isView === true;
    type =
      isHostTag(tag) && !isChosenView
        ? t.stringLiteral(viewName)
        : t.identifier(name.name);
  }
  const props = attributes.map(each => {
    if (t.isJSXSpreadAttribute(each)) return t.spreadElement(each.argument);
    const written = String(each.name.name);
    const key = t.isValidIdentifier(written)
      ? t.identifier(written)
      : t.stringLiteral(written);
    return t.objectProperty(
      key,
      attributeValue(each) ?? t.booleanLiteral(true),
    );
  });
  return { type, props: t.objectExpression(props) };
}

type IParts = ReturnType<typeof elementOf> & { written: Expression[] };

const FRAGMENT = 'Fragment';
const PROVIDER = 'Provider';

// A lowered element is an expression, which a JSX parent takes in braces
function swapElement(path: NodePath, lowered: Expression): void {
  const isJsxChild =
    path.parentPath?.isJSXElement() || path.parentPath?.isJSXFragment();
  path.replaceWith(isJsxChild ? t.jsxExpressionContainer(lowered) : lowered);
}

// `<Fragment>` or `<React.Fragment>` draws nothing of its own
function isFragmentTag(
  name: JSXElement['openingElement']['name'],
  react: IReactBindings,
): boolean {
  const tag = t.isJSXMemberExpression(name) ? name.property : name;
  const owner = t.isJSXMemberExpression(name) ? name.object : name;
  const bound = t.isJSXIdentifier(owner) ? react.get(owner.name) : undefined;
  return owner === name
    ? bound === FRAGMENT
    : bound === NAMESPACE && t.isJSXIdentifier(tag, { name: FRAGMENT });
}

function memberTag(
  name: JSXElement['openingElement']['name'],
  react: IReactBindings,
  target?: IPortTarget,
): Expression | undefined {
  if (!t.isJSXMemberExpression(name)) return;
  if (name.property.name === PROVIDER && target === PORT_TARGET.angular) return;
  let object: Expression | undefined;
  if (t.isJSXMemberExpression(name.object))
    object = memberTag(name.object, react);
  else if (
    t.isJSXIdentifier(name.object) &&
    react.get(name.object.name) !== NAMESPACE
  )
    object = t.identifier(name.object.name);
  const property =
    name.property.name === PROVIDER && target === PORT_TARGET.solid
      ? 'KeptProvider'
      : name.property.name;
  if (!object) return;
  const member = t.memberExpression(object, t.identifier(property));
  if (name.property.name === PROVIDER) member.extra = { keptProvider: true };
  return member;
}
// Inner elements first, so what is written under one is an expression by the time it is read
export function lowerElements(
  scope: NodePath,
  run: Pick<IKeptRun, 'tagOf' | 'react' | 'program'> & {
    target?: IKeptRun['target'];
  },
  build: (parts: IParts) => Expression,
): void {
  const specs = new Set<string>();
  scope.traverse({
    JSXOpeningElement({ node: { name } }) {
      if (t.isJSXIdentifier(name) && run.tagOf(name).kind === TAG_KIND.native)
        specs.add(name.name);
    },
  });
  // A fragment is its children as a list, which both drawings take
  scope.traverse({
    JSXFragment: {
      exit(path) {
        const written = t.react
          .buildChildren(path.node)
          .filter(each => t.isExpression(each));
        swapElement(path, t.arrayExpression(written));
      },
    },
    JSXElement: {
      exit(path) {
        const written = t.react
          .buildChildren(path.node)
          .filter(each => t.isExpression(each));
        const lowered = isFragmentTag(path.node.openingElement.name, run.react)
          ? t.arrayExpression(written)
          : build({
              ...elementOf(
                path.node,
                run,
                build === drawnCall
                  ? memberTag(
                      path.node.openingElement.name,
                      run.react,
                      run.target,
                    )
                  : undefined,
              ),
              written,
            });
        swapElement(path, lowered);
      },
    },
  });
  // The spec module registers the view as it loads, so its import stays once no tag names it
  run.program.scope.crawl();
  for (const local of specs) {
    if (!run.program.scope.getBinding(local)?.referenced)
      keepBareImport(run.program, local);
  }
}

// An element of a kept `render` is data its component draws
function elementData({ type, props, written }: IParts): Expression {
  const inside = written.length === 1 ? written[0] : t.arrayExpression(written);
  return t.objectExpression([
    t.objectProperty(t.identifier('type'), type),
    t.objectProperty(t.identifier(PROPS), props),
    ...(written.length === 0
      ? []
      : [t.objectProperty(t.identifier('children'), inside)]),
  ]);
}

export function drawnCall(parts: IParts): Expression {
  const method = t.memberExpression(t.thisExpression(), t.identifier('drawn'));
  return t.callExpression(method, [elementData(parts)]);
}

// A helper has no `this`, so it marks its data with the function the class method is
export function dataCall(parts: IParts): Expression {
  return t.callExpression(t.identifier(PORT_RUNTIME.drawData), [
    elementData(parts),
  ]);
}

// A host tag takes its children as they are, a component as its default slot
export function hCall({ type, props, written }: IParts): Expression {
  for (const property of props.properties) {
    if (
      !t.isObjectProperty(property) ||
      !t.isIdentifier(property.key, { name: KEY_PROP })
    )
      continue;
    if (
      t.isMemberExpression(property.value) ||
      t.isOptionalMemberExpression(property.value)
    ) {
      property.value = t.logicalExpression(
        '??',
        property.value,
        t.unaryExpression('void', t.numericLiteral(0)),
      );
    }
  }
  const list = t.arrayExpression(written);
  const filled = t.arrowFunctionExpression([], list);
  const slot = t.objectExpression([
    t.objectProperty(t.identifier('default'), filled),
  ]);
  const inside = t.isStringLiteral(type) ? list : slot;
  const args = written.length === 0 ? [type, props] : [type, props, inside];
  return t.callExpression(t.identifier(VUE_API.h), args);
}

type IHelperRun = Pick<IKeptRun, 'tagOf' | 'react' | 'program'> & {
  target?: IKeptRun['target'];
};

function markupCallbackOf(
  init: NodePath<Expression | null | undefined>,
): NodePath | null {
  if (init.isArrowFunctionExpression() || init.isFunctionExpression())
    return init;
  if (!init.isCallExpression()) return null;
  const [first] = init.get('arguments');
  if (
    first &&
    (first.isArrowFunctionExpression() || first.isFunctionExpression())
  )
    return first;
  return null;
}

function helperPathsOf(statement: NodePath): NodePath[] {
  if (statement.isFunctionDeclaration()) {
    const name = statement.node.id?.name ?? '';
    return name && !isComponentName(name) && containsJsx(statement.node.body)
      ? [statement.get('body')]
      : [];
  }
  if (!statement.isVariableDeclaration()) return [];
  return statement.get('declarations').flatMap(declarator => {
    const { id } = declarator.node;
    if (!t.isIdentifier(id) || isComponentName(id.name)) return [];
    const fn = markupCallbackOf(declarator.get('init'));
    return fn?.isFunction() && containsJsx(fn.node.body) ? [fn] : [];
  });
}

// Render helpers inside a component body that return markup, not child components
export function lowerLocalJsxHelpers(
  body: NodePath<BlockStatement>,
  run: IHelperRun,
  build: (parts: IParts) => Expression,
): number {
  const helpers = body.get('body').flatMap(helperPathsOf);
  for (const fn of helpers) lowerElements(fn, run, build);
  return helpers.length;
}
