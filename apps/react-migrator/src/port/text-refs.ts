import type { NodePath } from '@babel/traverse';
import type {
  TSIntersectionType,
  TSTypeParameterInstantiation,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { isNativeImport } from './native-value-imports.ts';
import {
  hasLocalTypeDeclaration,
  importedTypeName,
  namesTypeParameter,
} from './open-types.ts';
import { REACT_MODULE } from './react-shapes.ts';

export function refersToNativeInstance(
  site: NodePath,
  imported: string,
  params?: TSTypeParameterInstantiation | null,
): boolean {
  const [argument] = params?.params ?? [];
  if (!t.isTSTypeReference(argument) || !t.isIdentifier(argument.typeName))
    return false;
  const { name } = argument.typeName;
  return (
    isNativeImport(site.scope, name, imported) &&
    !hasLocalTypeDeclaration(site, name) &&
    !namesTypeParameter(site, t.tsTypeParameterInstantiation([argument]))
  );
}

export function refersToNativeText(
  site: NodePath,
  params?: TSTypeParameterInstantiation | null,
): boolean {
  return refersToNativeInstance(site, 'Text', params);
}

export function isInnerRef(site: NodePath): boolean {
  const field = site.parentPath?.parentPath;
  return (
    field?.isTSPropertySignature({ computed: false }) === true &&
    t.isIdentifier(field.node.key, { name: 'innerRef' })
  );
}

// Проверяем обе части до замены `Text`, т.к. порядок типов в пересечении произвольный
export function keepNamedTextRef(path: NodePath<TSIntersectionType>): void {
  const parts = path.get('types');
  const hasRef = parts.some(
    part =>
      part.isTSTypeLiteral() &&
      part.get('members').some(member => {
        if (!member.isTSPropertySignature() || !member.node.typeAnnotation)
          return false;
        const type = member.get('typeAnnotation').get('typeAnnotation');
        return (
          type.isTSTypeReference() &&
          isInnerRef(type) &&
          importedTypeName(type, REACT_MODULE) === 'Ref' &&
          refersToNativeText(type, type.node.typeParameters)
        );
      }),
  );
  if (!hasRef) return;
  for (const part of parts) {
    if (
      !part.isTSTypeReference() ||
      importedTypeName(part, REACT_MODULE) !== 'RefAttributes'
    )
      continue;
    if (refersToNativeText(part, part.node.typeParameters)) part.remove();
  }
}
