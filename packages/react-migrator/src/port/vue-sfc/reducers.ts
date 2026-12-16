// `useReducer` is a state and a function that folds an action into it, which every target can say
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Identifier,
  RestElement,
  SpreadElement,
  Statement,
  TSType,
  VariableDeclarator,
} from '@babel/types';
import { parse } from '@babel/parser';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { isFunctionValue } from '../react-shapes.ts';

type IActions = {
  params: (Identifier | RestElement)[];
  args: (Expression | SpreadElement)[];
  // What the state is, when the reducer says so
  stateType: TSType | null;
};

// The type a snippet of TypeScript names, written out so no node has to be built by hand
function typeOf(code: string): TSType {
  const [alias] = parse(`type IShape = ${code};`, {
    sourceType: 'module',
    plugins: ['typescript'],
  }).program.body;
  return t.isTSTypeAliasDeclaration(alias)
    ? alias.typeAnnotation
    : refuse('a type did not parse');
}

// A reducer written in the call names its actions in its own parameters, a named one is read back
function actionsOf(reducer: Expression): IActions {
  if (isFunctionValue(reducer)) {
    const [first, ...extra] = reducer.params;
    const actions = extra.map(param =>
      t.isIdentifier(param) && param.typeAnnotation
        ? param
        : refuse('useReducer action without a type'),
    );
    const stateType =
      t.isIdentifier(first) && t.isTSTypeAnnotation(first.typeAnnotation)
        ? first.typeAnnotation.typeAnnotation
        : null;
    return {
      params: actions.map(param => t.cloneNode(param)),
      args: actions.map(param => t.identifier(param.name)),
      stateType,
    };
  }
  if (!t.isIdentifier(reducer))
    return refuse('useReducer reducer that is neither a function nor a name');
  const rest = t.restElement(t.identifier('actions'));
  const named = `typeof ${reducer.name}`;
  rest.typeAnnotation = t.tsTypeAnnotation(
    typeOf(
      `Parameters<${named}> extends [unknown, ...infer TRest] ? TRest : never`,
    ),
  );
  return {
    params: [rest],
    args: [t.spreadElement(t.identifier('actions'))],
    stateType: typeOf(`Parameters<${named}>[0]`),
  };
}

// The `useState` call a reducer stands for, and the `dispatch` that goes after it
export function splitReducer(
  declarator: NodePath<VariableDeclarator>,
  call: CallExpression,
): { stateCall: CallExpression; dispatch: Statement } {
  const { id } = declarator.node;
  if (!t.isArrayPattern(id))
    return refuse('useReducer not destructured into [state, dispatch]');
  const [state, dispatch] = id.elements;
  if (!t.isIdentifier(state) || !t.isIdentifier(dispatch)) {
    return refuse('useReducer state or dispatch that is not a plain name');
  }
  const [reducer, initial, lazy] = call.arguments;
  const given = [reducer, initial, lazy].filter(
    argument => argument !== undefined,
  );
  if (
    !t.isExpression(reducer) ||
    !given.every(argument => t.isExpression(argument))
  ) {
    return refuse('useReducer spread argument');
  }
  const setter = declarator.scope.generateUidIdentifier(`set_${state.name}`);
  const previous = declarator.scope.generateUidIdentifier('previous');
  declarator.node.id = t.arrayPattern([state, setter]);
  const { params, args, stateType } = actionsOf(reducer);
  const folded = t.callExpression(t.cloneNode(reducer), [
    t.cloneNode(previous),
    ...args,
  ]);
  const update = t.arrowFunctionExpression([previous], folded);
  const body = t.callExpression(t.cloneNode(setter), [update]);
  const start =
    t.isExpression(lazy) && t.isExpression(initial)
      ? t.arrowFunctionExpression([], t.callExpression(lazy, [initial]))
      : initial;
  const stateCall = t.callExpression(
    t.cloneNode(call.callee),
    t.isExpression(start) ? [start] : [],
  );
  if (stateType !== null)
    stateCall.typeParameters = t.tsTypeParameterInstantiation([stateType]);
  return {
    stateCall,
    dispatch: t.variableDeclaration('const', [
      t.variableDeclarator(
        t.identifier(dispatch.name),
        t.arrowFunctionExpression(params, body),
      ),
    ]),
  };
}
