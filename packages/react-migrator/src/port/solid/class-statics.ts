import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';

// Keep prototype initialization apart so static restoration stays readable
function preservePrototype(binding: NodePath): void {
  if (!binding.isVariableDeclarator()) return;
  const init = binding.node.init;
  if (
    !t.isArrowFunctionExpression(init) &&
    !(
      t.isCallExpression(init) &&
      t.isIdentifier(init.callee, { name: 'defineComponent' })
    )
  )
    return;
  binding.node.init = t.callExpression(
    t.memberExpression(t.identifier('Object'), t.identifier('assign')),
    [
      init,
      t.objectExpression([
        t.objectProperty(
          t.identifier('prototype'),
          t.callExpression(
            t.memberExpression(t.identifier('Object'), t.identifier('create')),
            [
              t.memberExpression(
                t.identifier('Object'),
                t.identifier('prototype'),
              ),
            ],
          ),
        ),
      ]),
    ],
  );
}

export function restoreSolidClassStatics(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): void {
  const source = readFile(file).program;
  program.scope.crawl();
  for (const statement of source.body) {
    const declaration =
      t.isExportNamedDeclaration(statement) ||
      t.isExportDefaultDeclaration(statement)
        ? statement.declaration
        : statement;
    if (!t.isClassDeclaration(declaration) || !declaration.id) continue;
    const owner = declaration.id.name;
    const binding = program.scope.getBinding(owner);
    if (!binding) continue;
    const isDecorated = source.body.some(
      node =>
        t.isExportDefaultDeclaration(node) &&
        t.isCallExpression(node.declaration) &&
        node.declaration.arguments.some(arg =>
          t.isIdentifier(arg, { name: owner }),
        ),
    );
    if (isDecorated) preservePrototype(binding.path);
    for (const member of declaration.body.body) {
      if (
        !t.isClassProperty(member) ||
        !member.static ||
        !t.isIdentifier(member.key)
      )
        continue;
      const local = `_${owner}_${member.key.name}`;
      if (!program.scope.getBinding(local)) continue;
      program.pushContainer(
        'body',
        t.expressionStatement(
          t.assignmentExpression(
            '=',
            t.memberExpression(t.identifier(owner), t.cloneNode(member.key)),
            t.identifier(local),
          ),
        ),
      );
    }
  }
}
