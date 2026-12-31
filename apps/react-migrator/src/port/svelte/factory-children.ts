import { parseExpression } from '@babel/parser';
import type { Expression, Identifier, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { importedType } from '../codegen.ts';
import {
  CHILDREN,
  REF_ATTR,
  keepPropRefTypes,
  wrappedChild,
} from '../factory-children-helpers.ts';
export { keepPropRefTypes };
import { refuse } from '../ledger.ts';
import type { factoryParts } from '../named-factory.ts';
import { REACT_API } from '../react-shapes.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import {
  constDeclaration,
  effectArguments,
  hookNameOf,
} from '../vue-sfc/hook-rules.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { attributeValue, isRefAttribute } from '../vue-sfc/template.ts';

type IParts = ReturnType<typeof factoryParts>;
type IRenderProp = ReturnType<typeof renderProps>[number];
type IPropsArg = (parts: IRenderProp[], rules: IHookRules) => Expression;

export function hasImperativeHandle(
  body: IParts['wrapper']['body'],
  rules: IHookRules,
): boolean {
  return body.node.body.some(
    step =>
      t.isExpressionStatement(step) &&
      t.isCallExpression(step.expression) &&
      hookNameOf(step.expression, rules) === REACT_API.useImperativeHandle,
  );
}

// Capture `ref` at commit so cleanup always reaches the previous receiver
function handleEffect(ref: Expression, make: Expression, isTyped: boolean) {
  const params = isTyped
    ? 'target: unknown, create: () => unknown'
    : 'target, create';
  const publish = parseExpression(
    `(${params}) => {
    if (target == null) return;
    const handle = create();
    if (typeof target === 'function') {
      const cleanup = target(handle);
      return typeof cleanup === 'function' ? cleanup : () => target(null);
    }
    if (typeof target === 'object' && 'current' in target) {
      target.current = handle;
      return () => { target.current = null; };
    }
  }`,
    isTyped ? { plugins: ['typescript'] } : undefined,
  );
  return t.arrowFunctionExpression([], t.callExpression(publish, [ref, make]));
}

export function lowerImperativeHandles(
  body: IParts['wrapper']['body'],
  rules: IHookRules,
) {
  const parent = body.parentPath;
  const isTyped =
    parent.isFunction() &&
    parent.node.params.some(
      param =>
        t.isIdentifier(param) && t.isTSTypeAnnotation(param.typeAnnotation),
    );
  const handles = body
    .get('body')
    .filter(
      step =>
        step.isExpressionStatement() &&
        t.isCallExpression(step.node.expression) &&
        hookNameOf(step.node.expression, rules) ===
          REACT_API.useImperativeHandle,
    );
  for (const step of handles) {
    if (!step.isExpressionStatement()) continue;
    const call = step.node.expression;
    if (!t.isCallExpression(call)) continue;
    const [ref, make, deps] = call.arguments;
    if (!t.isExpression(ref) || !t.isExpression(make))
      return refuse('useImperativeHandle with non-expression arguments');
    const run = handleEffect(ref, make, isTyped);
    if (deps !== undefined && !t.isArrayExpression(deps))
      return refuse('useImperativeHandle with a dynamic dependency list');
    const watched = deps
      ? [t.arrayExpression([t.cloneNode(ref), ...deps.elements])]
      : [];
    const effect = t.callExpression(t.identifier(PORT_RUNTIME.effect), [
      run,
      ...watched,
    ]);
    effect.arguments = effectArguments(effect);
    step.replaceWith(t.expressionStatement(effect));
    rules.runtime.add(PORT_RUNTIME.effect);
  }
  return handles.length > 0;
}

// Keep JSX order so a later spread still overrides an earlier `ref`
function projectedElementProps(element: JSXElement) {
  const opening = element.openingElement;
  let hasRef = false;
  const props = opening.attributes.flatMap((attr): IRenderProp[] => {
    if (t.isJSXAttribute(attr) && isRefAttribute(attr)) {
      hasRef = true;
      const value =
        attributeValue(attr) ?? refuse('a component ref without a value');
      return [t.objectProperty(t.identifier(REF_ATTR), value)];
    }
    return renderProps(
      { ...element, openingElement: { ...opening, attributes: [attr] } },
      null,
    );
  });
  return { props, hasRef };
}

function rendererSnippet(
  wrapper: IParts['wrapper'],
  snippet: Expression,
  rules: IHookRules,
): Expression {
  const program = wrapper.body.scope.getProgramParent();
  const renderer = program.generateUidIdentifier('renderer');
  if (!program.path.isProgram()) return refuse('a factory without a program');
  program.path.unshiftContainer(
    'body',
    t.importDeclaration(
      [t.importDefaultSpecifier(renderer)],
      t.stringLiteral('@symbiote-native/svelte/renderer'),
    ),
  );
  rules.runtime.add(PORT_RUNTIME.mergeProps);
  return t.callExpression(
    t.memberExpression(
      t.identifier(PORT_RUNTIME.mergeProps),
      t.identifier('snippet'),
    ),
    [renderer, snippet],
  );
}

function childDataSnippet(
  rendered: Expression,
  outer: string,
  tag: string,
  props: Expression,
): Expression {
  const data = t.callExpression(t.identifier(PORT_RUNTIME.drawData), [
    t.objectExpression([
      t.objectProperty(t.identifier('type'), t.identifier(tag)),
      t.objectProperty(
        t.identifier('props'),
        t.callExpression(
          t.memberExpression(
            t.identifier('Object'),
            t.identifier('fromEntries'),
          ),
          [
            t.callExpression(
              t.memberExpression(
                t.identifier('Object'),
                t.identifier('entries'),
              ),
              [props],
            ),
          ],
        ),
      ),
    ]),
  ]);
  const withData = t.callExpression(t.identifier(PORT_RUNTIME.pageSnippet), [
    rendered,
    t.arrowFunctionExpression([], data),
  ]);
  const component = t.identifier(outer);
  const marker = t.stringLiteral('readsChildrenAsData');
  const reads = t.logicalExpression(
    '&&',
    t.binaryExpression('in', t.cloneNode(marker), t.cloneNode(component)),
    t.memberExpression(component, t.identifier('readsChildrenAsData')),
  );
  return t.conditionalExpression(reads, withData, t.cloneNode(rendered, true));
}
// One shared snippet per instance: recreating it on each getter read remounts the child
function projectedChildrenArg(options: {
  wrapper: IParts['wrapper'];
  view: IParts['view'];
  tag: string;
  propsArg: Expression;
  rules: IHookRules;
}): Expression {
  const { wrapper, view, tag, propsArg, rules } = options;
  const anchor = wrapper.body.scope.generateUidIdentifier('anchor');
  if (t.isTSTypeAnnotation(wrapper.props?.typeAnnotation))
    anchor.typeAnnotation = t.tsTypeAnnotation(
      importedType('svelte', 'ComponentInternals'),
    );
  const snippet = t.arrowFunctionExpression(
    [anchor],
    t.callExpression(t.identifier(tag), [t.cloneNode(anchor), propsArg]),
  );
  const local = wrapper.body.scope.generateUidIdentifier('childrenSnippet');
  view.innerReturn.insertBefore(
    constDeclaration(local.name, rendererSnippet(wrapper, snippet, rules)),
  );
  rules.runtime.add(PORT_RUNTIME.pageSnippet);
  rules.runtime.add(PORT_RUNTIME.drawData);
  return childDataSnippet(
    t.identifier(local.name),
    view.tagName,
    tag,
    t.cloneNode(propsArg, true),
  );
}

function replaceWrapperRefRefs(wrapper: IParts['wrapper']): void {
  if (wrapper.refName === null) return;
  if (!wrapper.props)
    return refuse('a forwarded ref without a props parameter');
  const ref = t.memberExpression(
    t.identifier(wrapper.props.name),
    t.identifier(REF_ATTR),
  );
  const binding = wrapper.body.scope.getBinding(wrapper.refName);
  for (const path of binding?.referencePaths ?? [])
    path.replaceWith(t.cloneNode(ref));
}

function forwardedChildren(parts: IParts): Expression | null {
  const { wrapper, view } = parts;
  if (view.isIntrinsic || !wrapper.props || wrapper.refName !== null)
    return null;
  const content = view.element.children.filter(
    child => !t.isJSXText(child) || child.value.trim() !== '',
  );
  if (content.length !== 1) return null;
  const [child] = content;
  if (!t.isJSXExpressionContainer(child)) return null;
  const expression = child.expression;
  if (!t.isMemberExpression(expression) || expression.computed) return null;
  if (!t.isIdentifier(expression.object, { name: wrapper.props.name }))
    return null;
  if (!t.isIdentifier(expression.property, { name: CHILDREN })) return null;
  const opening = view.element.openingElement;
  if (
    opening.attributes.some(
      attr =>
        t.isJSXAttribute(attr) &&
        (isRefAttribute(attr) ||
          t.isJSXIdentifier(attr.name, { name: CHILDREN })),
    )
  )
    return null;
  return expression;
}

export function buildProjectedCall(options: {
  parts: IParts;
  rules: IHookRules;
  internals: Identifier;
  buildPropsArg: IPropsArg;
}): { call: Expression; hasRef: boolean } {
  const { parts, rules, internals, buildPropsArg } = options;
  const { wrapper, view } = parts;
  const expression = forwardedChildren(parts);
  if (expression) {
    const outer = projectedElementProps(view.element);
    outer.props.push(t.objectProperty(t.identifier(CHILDREN), expression));
    const hasHandle = lowerImperativeHandles(wrapper.body, rules);
    return {
      call: t.callExpression(t.identifier(view.tagName), [
        internals,
        buildPropsArg(outer.props, rules),
      ]),
      hasRef: outer.hasRef || hasHandle || wrapper.refName !== null,
    };
  }
  const { child, tag } = wrappedChild(parts, {
    allowsOuterRef: true,
    allowsDirectProps: true,
  });
  replaceWrapperRefRefs(wrapper);
  const inner = projectedElementProps(child);
  const children = projectedChildrenArg({
    wrapper,
    view,
    tag,
    propsArg: buildPropsArg(inner.props, rules),
    rules,
  });
  const outer = projectedElementProps(view.element);
  outer.props.push(t.objectProperty(t.identifier(CHILDREN), children));
  const call = t.callExpression(t.identifier(view.tagName), [
    internals,
    buildPropsArg(outer.props, rules),
  ]);
  const hasHandle = lowerImperativeHandles(wrapper.body, rules);
  return {
    call,
    hasRef:
      outer.hasRef || inner.hasRef || hasHandle || wrapper.refName !== null,
  };
}
