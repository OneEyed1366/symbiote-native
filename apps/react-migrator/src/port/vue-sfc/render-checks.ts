// `const last = useRef(value); if (last.current !== value) {...}` notices a change during render.
// A body that runs once never would, so the port puts the check into an effect on that value
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Function as IFunction,
  IfStatement,
  Node,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API } from '../react-shapes.ts';

type IRenderCheck = { statement: IfStatement; param: string; index: number };

// The ref a statement starts from one of the parameters, as `[ref, param]`
function refsFrom(statement: Statement, names: string[]): [string, string][] {
  if (!t.isVariableDeclaration(statement)) return [];
  return statement.declarations.flatMap(({ id, init }): [string, string][] => {
    if (!t.isIdentifier(id) || !t.isCallExpression(init)) return [];
    const callee = t.isMemberExpression(init.callee)
      ? init.callee.property
      : init.callee;
    const [start] = init.arguments;
    const isRef = t.isIdentifier(callee) && callee.name === REACT_API.useRef;
    return isRef && t.isIdentifier(start) && names.includes(start.name)
      ? [[id.name, start.name]]
      : [];
  });
}

// The parameter an `if` compares with the ref that started from it
function comparedParam(
  statement: Statement,
  refs: Map<string, string>,
): string | undefined {
  if (!t.isIfStatement(statement) || statement.alternate) return undefined;
  const { test } = statement;
  if (!t.isBinaryExpression(test) || test.operator !== '!==') return undefined;
  const sides: Node[] = [test.left, test.right];
  const params = sides.flatMap(side => {
    if (!t.isMemberExpression(side) || !t.isIdentifier(side.object)) return [];
    if (!t.isIdentifier(side.property) || side.property.name !== 'current')
      return [];
    return refs.get(side.object.name) ?? [];
  });
  return params.find(param =>
    sides.some(side => t.isIdentifier(side) && side.name === param),
  );
}

export function renderChecksIn({ params, body }: IFunction): IRenderCheck[] {
  const names = params.map(param => (t.isIdentifier(param) ? param.name : ''));
  const statements = t.isBlockStatement(body) ? body.body : [];
  const refs = new Map(
    statements.flatMap(statement => refsFrom(statement, names)),
  );
  return statements.flatMap(statement => {
    const param = comparedParam(statement, refs);
    if (param === undefined || !t.isIfStatement(statement)) return [];
    return [{ statement, param, index: names.indexOf(param) }];
  });
}

// The rules that follow find an effect by `react`, which the file may never have imported
export function effectOn(
  statement: Statement,
  names: string[],
  react: Map<string, string>,
): Statement {
  react.set(REACT_API.useEffect, REACT_API.useEffect);
  const effect = t.callExpression(t.identifier(REACT_API.useEffect), [
    t.arrowFunctionExpression([], t.blockStatement([statement])),
    t.arrayExpression(names.map(name => t.identifier(name))),
  ]);
  return t.expressionStatement(effect);
}

export function effectRenderChecks(
  fn: IFunction,
  react: Map<string, string>,
): void {
  for (const { statement, param } of renderChecksIn(fn)) {
    if (!t.isBlockStatement(fn.body)) continue;
    const index = fn.body.body.indexOf(statement);
    fn.body.body.splice(index, 1, effectOn(statement, [param], react));
  }
}

// A custom hook called for what it does, its result taken by nothing
export function bareHookCalls(
  body: NodePath<Node>,
  isCustom: (call: CallExpression) => boolean,
): NodePath<CallExpression>[] {
  const statements = body.get('body');
  return (Array.isArray(statements) ? statements : []).flatMap(statement => {
    if (!statement.isExpressionStatement()) return [];
    const expression = statement.get('expression');
    return expression.isCallExpression() && isCustom(expression.node)
      ? [expression]
      : [];
  });
}
