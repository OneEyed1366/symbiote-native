import type { NodePath } from '@babel/traverse';
import type { Function as IFunction, VariableDeclaration } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API } from '../react-shapes.ts';
import { hookNameOf } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';

const CURRENT = 'current';
const CONSTANT = 'const';

function assignmentCandidate(path: NodePath) {
  if (!path.isExpressionStatement()) return null;
  const { expression, extra } = path.node;
  if (!extra?.fromRender || !t.isCallExpression(expression)) return expression;
  const [callback] = expression.arguments;
  if (
    !t.isArrowFunctionExpression(callback) ||
    !t.isBlockStatement(callback.body)
  )
    return null;
  const [statement] = callback.body.body;
  return t.isExpressionStatement(statement) ? statement.expression : null;
}

function inputRef(statement: VariableDeclaration, rules: IHookRules) {
  if (statement.kind !== CONSTANT || statement.declarations.length !== 1)
    return null;
  const [declaration] = statement.declarations;
  const { id, init } = declaration;
  if (!t.isIdentifier(id) || !t.isCallExpression(init)) return null;
  if (hookNameOf(init, rules) !== REACT_API.useRef || init.typeParameters)
    return null;
  const [input] = init.arguments;
  if (!t.isIdentifier(input) || init.arguments.length !== 1) return null;
  return { declaration, name: id.name, input };
}

// `setup` runs once, so `current` needs to read the input when the callback runs
export function refreshInputRefs(
  fn: NodePath<IFunction>,
  names: readonly string[],
  rules: IHookRules,
): void {
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  for (const statement of body.get('body')) {
    if (!statement.isVariableDeclaration()) continue;
    const ref = inputRef(statement.node, rules);
    if (!ref || !names.includes(ref.input.name)) continue;
    const next = statement.getNextSibling();
    const write = assignmentCandidate(next);
    if (!t.isAssignmentExpression(write, { operator: '=' })) continue;
    if (!t.matchesPattern(write.left, [ref.name, CURRENT])) continue;
    if (!t.isIdentifier(write.right, { name: ref.input.name })) continue;
    const current = t.identifier(CURRENT);
    const references = fn.scope.getBinding(ref.name)?.referencePaths;
    if (
      !references?.every(site => {
        if (site.parent === write.left) return true;
        const member = site.parentPath;
        if (!member?.isMemberExpression() || member.node.computed) return false;
        if (!t.isIdentifier(member.node.property, { name: CURRENT }))
          return false;
        const parent = member.parentPath;
        return (
          member.isReferenced() &&
          !parent.isUpdateExpression() &&
          !parent.isUnaryExpression({ operator: 'delete' })
        );
      })
    )
      continue;
    const getter = t.objectMethod(
      'get',
      current,
      [],
      t.blockStatement([t.returnStatement(ref.input)]),
    );
    ref.declaration.init = t.objectExpression([getter]);
    next.remove();
  }
  fn.scope.crawl();
}
