// Matches `typeof children === 'function' ? children(state) : children` for Angular templates
import type { NodePath } from '@babel/traverse';
import type { Expression, Node, VariableDeclarator } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import type { IReactBindings } from '../react-shapes.ts';
import type { componentShape } from '../vue-sfc/component.ts';
import { memoValue } from '../vue-sfc/markup-locals.ts';

function isTypeofNamed(node: Node, name: string): boolean {
  if (!t.isUnaryExpression(node, { operator: 'typeof' })) return false;
  return t.isIdentifier(node.argument, { name });
}

function isTypeofChildrenCheck(
  test: Node,
  childrenName: string,
): '===' | '!==' | null {
  if (!t.isBinaryExpression(test)) return null;
  if (test.operator !== '===' && test.operator !== '!==') return null;
  const leftCheck =
    isTypeofNamed(test.left, childrenName) &&
    t.isStringLiteral(test.right, { value: 'function' });
  const rightCheck =
    t.isStringLiteral(test.left, { value: 'function' }) &&
    isTypeofNamed(test.right, childrenName);
  return leftCheck || rightCheck ? test.operator : null;
}

export function scopedChildrenState(
  node: Node,
  childrenName: string | null,
): Expression | null {
  if (childrenName === null || !t.isConditionalExpression(node)) return null;
  const operator = isTypeofChildrenCheck(node.test, childrenName);
  if (operator === null) return null;
  const callBranch = operator === '===' ? node.consequent : node.alternate;
  const plainBranch = operator === '===' ? node.alternate : node.consequent;
  if (!t.isIdentifier(plainBranch, { name: childrenName })) return null;
  if (!t.isCallExpression(callBranch)) return null;
  if (!t.isIdentifier(callBranch.callee, { name: childrenName })) return null;
  if (callBranch.arguments.length !== 1) return null;
  const [arg] = callBranch.arguments;
  return t.isExpression(arg) ? arg : null;
}

function inlineDeclarator(
  declarator: NodePath<VariableDeclarator>,
  childrenName: string,
  returned: NodePath,
  react: IReactBindings,
): void {
  const { id, init } = declarator.node;
  if (!t.isIdentifier(id) || !init) return;
  const unwrapped = memoValue(init, react);
  if (scopedChildrenState(unwrapped, childrenName) === null) return;
  const binding = declarator.scope.getBinding(id.name);
  if (!binding || !binding.constant || binding.referencePaths.length !== 1)
    return;
  const [reference] = binding.referencePaths;
  if (!reference.parentPath?.isJSXExpressionContainer()) return;
  if (!reference.findParent(parent => parent === returned)) return;
  reference.replaceWith(t.cloneNode(unwrapped, true));
  declarator.remove();
}

export function scopedSlotMarkup(
  key: string,
  projection: string,
  contentMember = 'content',
): string {
  const outlet = `<ng-container [ngTemplateOutlet]="${contentMember}" [ngTemplateOutletContext]="{ $implicit: scope.${key}State() }" />`;
  return `@if (${contentMember}) { ${outlet} } @else { ${projection} }`;
}

export function scopedSlotMember(
  owner: string,
  key: string,
  contentMember = 'content',
): string {
  const contextType = `{ $implicit: ReturnType<ReturnType<typeof setup${owner}>['${key}State']> }`;
  return `  @ContentChild(TemplateRef) ${contentMember}?: TemplateRef<${contextType}>;`;
}

// Inline a single-use `const shown = typeof children === 'function' ? children(s) : children`
// rendered directly inside the returned JSX so `content-tree` handles inline and bound forms alike
export function inlineScopedChildren(
  shape: ReturnType<typeof componentShape>,
  react: IReactBindings,
): void {
  const { childrenName } = shape.props;
  if (childrenName === null) return;
  shape.body.scope.crawl();
  const statements = shape.body.get('body').slice();
  for (const statement of statements) {
    if (!statement.isVariableDeclaration({ kind: 'const' })) continue;
    const declarators = statement.get('declarations').slice();
    for (const declarator of declarators) {
      inlineDeclarator(declarator, childrenName, shape.returned, react);
    }
  }
  shape.body.scope.crawl();
}
