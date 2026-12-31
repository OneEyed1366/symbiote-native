import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';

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
    if (!program.scope.getBinding(owner)) continue;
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
