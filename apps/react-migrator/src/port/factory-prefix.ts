import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  BlockStatement,
  Expression,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { shorthandProperty } from './codegen.ts';
import { constDeclaration } from './vue-sfc/hook-rules.ts';

export type IFactoryPrefix = {
  first: number;
  names: string[];
  getter: ArrowFunctionExpression;
};

// Собираем префикс до первого хука или `return`, чтобы вынести пересчёт пропсов в один геттер
export function factoryPrefixGetter(
  body: NodePath<BlockStatement>,
  propsName: string,
  input: Expression,
  isHook: (step: NodePath<Statement>) => boolean,
): IFactoryPrefix {
  const steps = body.get('body');
  const first = steps.findIndex(
    step => step.isReturnStatement() || isHook(step),
  );
  const prefix = steps.slice(0, first).map(step => step.node);
  const names = prefix.flatMap(step =>
    Object.keys(t.getBindingIdentifiers(step)),
  );
  const getter = t.arrowFunctionExpression(
    [],
    t.blockStatement([
      constDeclaration(propsName, input),
      ...prefix,
      t.returnStatement(t.objectExpression(names.map(shorthandProperty))),
    ]),
  );
  return { first, names, getter };
}
