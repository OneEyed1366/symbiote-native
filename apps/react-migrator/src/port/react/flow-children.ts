import type { NodePath } from '@babel/traverse';
import type { CallExpression, Program } from '@babel/types';
import { babelTypes as t, parseSource } from '../../source-graph.ts';
import { childCallbackReferences, toArrayProps } from '../children-calls.ts';
import { childOperation } from '../flow-child-props.ts';
import type { IReactBindings } from '../react-shapes.ts';

function childReads(call: NodePath<CallExpression>): NodePath[] {
  const use = childOperation(call);
  if (!use) return [];
  if (!use.filtered) return childCallbackReferences(use.operation, use.name, 0);
  return use.filtered.flatMap(ref => {
    const index = ref.parentPath;
    return index?.isMemberExpression({ computed: true }) && ref.key === 'object'
      ? [index]
      : [];
  });
}

// Проверяем элемент при чтении `props`, чтобы строки в списке не сдвигали индексы
export function typeFlowChildren(
  program: NodePath<Program>,
  react: IReactBindings,
): void {
  const helper = program.scope.generateUidIdentifier('childProps');
  let used = false;
  program.traverse({
    CallExpression(call) {
      const types = toArrayProps(call, react);
      if (!types) return;
      delete call.node.typeParameters;
      for (const read of childReads(call)) {
        const field = read.parentPath;
        if (
          !field?.isMemberExpression() &&
          !field?.isOptionalMemberExpression()
        )
          continue;
        if (
          field.node.computed ||
          read.key !== 'object' ||
          !t.isIdentifier(field.node.property, { name: 'props' })
        )
          continue;
        const next = field.parentPath;
        const required = next.isMemberExpression() && field.key === 'object';
        const result = t.callExpression(t.cloneNode(helper), [
          field.node.object,
          t.booleanLiteral(required),
        ]);
        if (types.length)
          result.typeParameters = t.tsTypeParameterInstantiation(
            types.map(type => t.cloneNode(type)),
          );
        field.replaceWith(result);
        used = true;
      }
    },
  });
  if (!used) return;
  const valid = program.scope.generateUidIdentifier('isValidElement');
  const source = `import { isValidElement as ${valid.name} } from 'react';
    function ${helper.name}<P = Record<string, unknown>>(item: unknown, required: true): P;
    function ${helper.name}<P = Record<string, unknown>>(item: unknown, required: boolean): P | undefined;
    function ${helper.name}<P>(item: unknown, required: boolean): P | undefined {
      if (${valid.name}<P>(item)) return item.props;
      if (required) throw new TypeError('Expected an element with props');
      return undefined;
    }`;
  program.unshiftContainer(
    'body',
    parseSource(source, 'children.ts').program.body,
  );
}
