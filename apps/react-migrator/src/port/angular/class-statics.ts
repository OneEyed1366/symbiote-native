import type { NodePath } from '@babel/traverse';
import type { ClassProperty, Program } from '@babel/types';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';

function restoreMember(
  program: NodePath<Program>,
  owner: string,
  member: ClassProperty,
): void {
  if (!member.static || !t.isIdentifier(member.key)) return;
  if (
    !t.isStringLiteral(member.value) &&
    !t.isNumericLiteral(member.value) &&
    !t.isBooleanLiteral(member.value)
  )
    return;
  const local = `_${owner}_${member.key.name}`;
  const binding = program.scope.getBinding(local);
  if (!binding?.path.isVariableDeclarator()) return;
  const target = program.get('body').find(path => {
    const node = path.node;
    const inner = t.isExportNamedDeclaration(node) ? node.declaration : node;
    return t.isClassDeclaration(inner) && inner.id?.name === owner;
  });
  const node = target?.node;
  const component = t.isExportNamedDeclaration(node) ? node.declaration : node;
  if (!t.isClassDeclaration(component)) return;
  component.body.body.unshift(t.cloneNode(member, true));
  if (!binding.referenced) binding.path.remove();
}

export function restoreClassStatics(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): void {
  let upstream: Program;
  try {
    upstream = readFile(file).program;
  } catch {
    return;
  }
  for (const statement of upstream.body) {
    const source =
      t.isExportNamedDeclaration(statement) ||
      t.isExportDefaultDeclaration(statement)
        ? statement.declaration
        : statement;
    if (!t.isClassDeclaration(source) || !source.id) continue;
    for (const member of source.body.body) {
      if (t.isClassProperty(member))
        restoreMember(program, source.id.name, member);
    }
  }
}
