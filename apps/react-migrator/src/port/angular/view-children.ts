import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';
import { drawnElementType, importedType } from '../codegen.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';

export function preserveViewChildren(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): void {
  const viewNames = new Set<string>();
  let upstream: Program;
  try {
    upstream = readFile(file).program;
  } catch {
    return;
  }
  for (const statement of upstream.body) {
    if (
      !t.isImportDeclaration(statement) ||
      statement.source.value !== REACT_NATIVE_MODULE
    )
      continue;
    for (const specifier of statement.specifiers) {
      if (
        t.isImportSpecifier(specifier) &&
        t.isIdentifier(specifier.imported, { name: 'ViewProps' })
      )
        viewNames.add(specifier.local.name);
    }
  }
  program.traverse({
    TSTypeAliasDeclaration(path) {
      const type = path.node.typeAnnotation;
      if (!t.isTSIntersectionType(type)) return;
      const isViewProps = type.types.some(
        part =>
          t.isTSTypeReference(part) &&
          t.isIdentifier(part.typeName) &&
          viewNames.has(part.typeName.name),
      );
      if (!isViewProps) return;
      const hasChildren = type.types.some(
        part =>
          t.isTSTypeLiteral(part) &&
          part.members.some(
            member =>
              t.isTSPropertySignature(member) &&
              t.isIdentifier(member.key, { name: 'children' }),
          ),
      );
      if (hasChildren) return;
      const template = importedType(
        '@angular/core',
        'TemplateRef',
        t.tsUnknownKeyword(),
      );
      const element = t.tsUnionType([
        template,
        drawnElementType(),
        t.tsStringKeyword(),
        t.tsNumberKeyword(),
        t.tsBooleanKeyword(),
        t.tsNullKeyword(),
      ]);
      const child = t.tsUnionType([
        element,
        t.tsArrayType(t.tsParenthesizedType(t.cloneNode(element, true))),
      ]);
      const property = t.tsPropertySignature(
        t.identifier('children'),
        t.tsTypeAnnotation(child),
      );
      property.optional = true;
      type.types.push(t.tsTypeLiteral([property]));
    },
  });
}
