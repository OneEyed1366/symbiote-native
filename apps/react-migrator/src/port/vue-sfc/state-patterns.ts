// A state taken apart where it is declared: `const [{ a, b = 1 }] = useState(init)`
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  VariableDeclaration,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

type IIsState = (call: CallExpression) => boolean;

// The state nothing sets, and its parts: a state that can change would leave a single read stale
function unsetParts(
  declaration: NodePath<VariableDeclaration>,
  isState: IIsState,
) {
  const [declarator] = declaration.node.declarations;
  const { id, init } = declarator;
  if (
    declaration.node.kind !== 'const' ||
    declaration.node.declarations.length !== 1
  )
    return null;
  if (!t.isArrayPattern(id) || !t.isCallExpression(init) || !isState(init))
    return null;
  const [parts, setter] = id.elements;
  const isTakenApart = t.isObjectPattern(parts) || t.isArrayPattern(parts);
  return isTakenApart && setter === undefined ? { id, parts } : null;
}

// Reads the parts off one state, which is how React held them for the whole life of the hook
export function splitStatePatterns(
  body: NodePath<BlockStatement>,
  isState: IIsState,
): void {
  for (const statement of body.get('body')) {
    if (!statement.isVariableDeclaration()) continue;
    const found = unsetParts(statement, isState);
    if (found === null) continue;
    const state = body.scope.generateUidIdentifier('state');
    found.id.elements = [state];
    const taken = t.variableDeclarator(found.parts, t.cloneNode(state));
    statement.insertAfter(t.variableDeclaration('const', [taken]));
  }
}
