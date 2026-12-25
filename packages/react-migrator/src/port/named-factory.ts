import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  FunctionDeclaration,
  Identifier,
  JSXElement,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import { isNativeImport } from './native-value-imports.ts';
import { isDisplayNameBlock, reactCallName } from './react-shapes.ts';
import { componentShape } from './vue-sfc/component.ts';
import { assignedComponent } from './assigned-component.ts';
import {
  factoryComponent,
  factoryElement,
  renderProps,
} from './vue-sfc/factory.ts';
import {
  PORT_RUNTIME,
  rewriteComponentHooks,
  type IHookRules,
} from './vue-sfc/hooks.ts';
import { refNameOf } from './vue-sfc/template.ts';

type IWrapper = {
  body: NodePath<BlockStatement>;
  props?: Identifier;
  refName: string | null;
  returned: NodePath<Expression>;
};
type IView = { element: JSXElement; tagName: string };
const INNER_REF = 'innerRef';

function forwardedTag(wrapper: IWrapper, { element, tagName }: IView) {
  const [first, spread] = element.openingElement.attributes;
  if (
    !t.isJSXAttribute(first) ||
    !t.isJSXIdentifier(first.name, { name: INNER_REF })
  )
    return;
  if (
    !wrapper.refName ||
    !wrapper.props ||
    !t.isJSXExpressionContainer(first.value)
  )
    return;
  if (!t.isIdentifier(first.value.expression, { name: wrapper.refName }))
    return;
  if (
    !t.isJSXSpreadAttribute(spread) ||
    !t.isIdentifier(spread.argument, { name: wrapper.props.name })
  )
    return;
  const { body } = wrapper;
  if (
    element.openingElement.attributes.length !== 2 ||
    body.node.body.length !== 1
  )
    return;
  return tagName;
}

export function factoryParts(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  options?: { allowsChildren: boolean },
) {
  const wrapper = factoryComponent(fn, rules, argument =>
    assignedComponent(argument, fn),
  );
  const view = factoryElement(wrapper.body, options);
  if (view.element.children.length > 0)
    return { wrapper, view, local: undefined };
  return { wrapper, view, local: namedFactory(fn, wrapper, view) };
}

function namedFactory(
  fn: NodePath<FunctionDeclaration>,
  wrapper: IWrapper,
  view: IView,
) {
  const tagName = forwardedTag(wrapper, view);
  if (!tagName) return;
  const binding = wrapper.body.scope.getBinding(tagName);
  if (
    !binding?.constant ||
    binding.scope !== fn.scope ||
    !binding.path.isVariableDeclarator()
  )
    return;
  const init = binding.path.get('init');
  if (!init.isArrowFunctionExpression()) return;
  const { body, returned, props } = componentShape(init);
  const root = returned.node.argument;
  if (!t.isJSXElement(root) || !t.isJSXIdentifier(root.openingElement.name))
    return;
  if (
    !isNativeImport(init.scope, root.openingElement.name.name, 'Text') ||
    refNameOf(root) !== INNER_REF
  )
    return;
  const [pattern] = init.node.params;
  if (
    !t.isObjectPattern(pattern) ||
    !t.isTSTypeAnnotation(pattern.typeAnnotation)
  )
    return;
  replaceWrapper(wrapper, tagName);
  return {
    init,
    body,
    props,
    root,
    pattern,
    annotation: pattern.typeAnnotation,
  };
}

function replaceWrapper({ returned }: IWrapper, tagName: string): void {
  const owner = returned.parentPath;
  returned.replaceWith(t.identifier(tagName));
  if (!owner.isVariableDeclarator() || !t.isIdentifier(owner.node.id)) return;
  const name = owner.node.id.name;
  for (const read of owner.scope.getBinding(name)?.referencePaths ?? []) {
    const member = read.parentPath;
    if (!member?.isMemberExpression() || member.node.object !== read.node)
      continue;
    const statement = member.getStatementParent();
    if (statement && isDisplayNameBlock(statement.node)) statement.remove();
  }
}

// Оставляем в `setup` хуки и их зависимости, чтобы чтение пропов повторялось при рендере
function renderSteps(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): Statement[] {
  body.scope.crawl();
  const setup = new Set<Statement>();
  const steps = body.get('body');
  for (const step of steps) {
    step.traverse({
      CallExpression(call) {
        const name = reactCallName(call.node, rules.react);
        if (name?.startsWith('use')) setup.add(step.node);
      },
    });
  }
  const render: Statement[] = [];
  for (const step of steps.reverse()) {
    if (!setup.has(step.node)) {
      if (!step.isVariableDeclaration() && !step.isReturnStatement())
        refuse('unsupported render step in a factory');
      render.unshift(step.node);
      step.remove();
      continue;
    }
    step.traverse({
      ReferencedIdentifier(path) {
        const binding = path.scope.getBinding(path.node.name);
        if (binding?.scope !== body.scope) return;
        if (binding.path.listKey === 'params')
          refuse('factory hook depends on a destructured prop');
        const declaration = binding.path.getStatementParent();
        if (declaration) setup.add(declaration.node);
      },
    });
  }
  return render;
}

export type ITextFactory = NonNullable<ReturnType<typeof namedFactory>>;

export function textRender(
  local: ITextFactory,
  rules: IHookRules,
  input: Identifier,
  result: Expression,
) {
  const steps = renderSteps(local.body, rules);
  local.pattern.typeAnnotation = null;
  const read = t.variableDeclaration('const', [
    t.variableDeclarator(local.pattern, t.cloneNode(input)),
  ]);
  return t.blockStatement([
    read,
    ...steps.slice(0, -1),
    t.returnStatement(result),
  ]);
}

export function defineText(
  local: ITextFactory,
  rules: IHookRules,
  { hasReactiveProps }: { hasReactiveProps: boolean },
) {
  const { init, annotation, body, root } = local;
  const input = init.scope.generateUidIdentifier('input');
  const fields = renderProps(root, INNER_REF);
  const children = t.react.buildChildren(root).map(child => {
    if (!t.isExpression(child) || t.isJSXElement(child))
      return refuse('unsupported text factory child');
    return child;
  });
  const result = t.objectExpression([
    t.objectProperty(t.identifier('ref'), t.identifier(INNER_REF)),
    t.objectProperty(t.identifier('props'), t.objectExpression(fields)),
    t.objectProperty(t.identifier('children'), t.arrayExpression(children)),
  ]);
  const render = textRender(local, rules, input, result);
  const draw = t.arrowFunctionExpression(
    hasReactiveProps ? [] : [input],
    render,
  );
  body.node.body.push(t.returnStatement(draw));
  rewriteComponentHooks(body, rules);
  input.typeAnnotation = annotation;
  const setup = t.arrowFunctionExpression(
    hasReactiveProps ? [input] : [],
    body.node,
  );
  rules.runtime.add(PORT_RUNTIME.textComponent);
  init.replaceWith(
    t.callExpression(t.identifier(PORT_RUNTIME.textComponent), [setup]),
  );
}
