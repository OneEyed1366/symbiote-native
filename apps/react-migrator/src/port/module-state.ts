import type { NodePath } from '@babel/traverse';
import type { Program, Statement } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { printModule } from './codegen.ts';

// A `let` the component alone writes cannot be imported, so it moves into the component file
export function takeOwnState(
  program: NodePath<Program>,
  name: string,
): Statement | null {
  const binding = program.scope.getBinding(name);
  if (binding?.kind !== 'let' || binding.constantViolations.length === 0)
    return null;
  const declaration = binding.path.parentPath;
  if (
    !declaration?.isVariableDeclaration() ||
    !declaration.parentPath.isProgram()
  )
    return null;
  const uses = [...binding.referencePaths, ...binding.constantViolations];
  const owners = new Set(
    uses.map(use => use.find(at => at.parentPath?.isProgram() === true)),
  );
  if (owners.size !== 1 || declaration.node.declarations.length !== 1)
    return null;
  const { node } = declaration;
  declaration.remove();
  return node;
}

// Module state cannot see the imports inside the instance script
export function printModuleState(own: Statement, types: Set<string>): string {
  t.traverseFast(own, node => {
    if (t.isTSTypeQuery(node) && t.isIdentifier(node.exprName))
      types.add(node.exprName.name);
    if (t.isTSTypeReference(node) && t.isIdentifier(node.typeName))
      types.add(node.typeName.name);
  });
  return printModule(own);
}
