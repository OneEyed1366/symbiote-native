import type { NodePath } from '@babel/traverse';
import type { Program, TSType, TSTypeLiteral } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

function childDescriptor(type: TSType): TSTypeLiteral | undefined {
  if (t.isTSUnionType(type)) {
    const hasTemplate = type.types.some(
      each =>
        t.isTSTypeReference(each) &&
        t.isIdentifier(each.typeName, { name: 'TemplateRef' }),
    );
    if (hasTemplate)
      return type.types.map(childDescriptor).find(each => each !== undefined);
    return type.types
      .filter(t.isTSUnionType)
      .map(childDescriptor)
      .find(each => each !== undefined);
  }
  if (!t.isTSTypeLiteral(type)) return undefined;
  const names = type.members.flatMap(member =>
    t.isTSPropertySignature(member) && t.isIdentifier(member.key)
      ? [member.key.name]
      : [],
  );
  return names.includes('type') && names.includes('props') ? type : undefined;
}

export function alignAngularChildPredicates(program: NodePath<Program>): void {
  program.traverse({
    TSTypePredicate(path) {
      const annotation = path.node.typeAnnotation?.typeAnnotation;
      if (!t.isTSTypeLiteral(annotation) || annotation.members.length !== 1)
        return;
      const [props] = annotation.members;
      if (
        !t.isTSPropertySignature(props) ||
        !t.isIdentifier(props.key, { name: 'props' })
      )
        return;
      const fn = path.getFunctionParent();
      if (!fn || !t.isIdentifier(path.node.parameterName)) return;
      const name = path.node.parameterName.name;
      const param = fn.node.params.find(each => t.isIdentifier(each, { name }));
      if (!t.isIdentifier(param) || !t.isTSTypeAnnotation(param.typeAnnotation))
        return;
      const child = childDescriptor(param.typeAnnotation.typeAnnotation);
      if (!child) return;
      path.node.typeAnnotation = t.tsTypeAnnotation(
        t.tsIntersectionType([annotation, t.cloneNode(child, true)]),
      );
    },
  });
}
