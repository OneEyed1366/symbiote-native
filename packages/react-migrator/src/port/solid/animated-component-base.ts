import type { NodePath } from '@babel/traverse';
import type { Program, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

export function includesStringArm(type: TSType): boolean {
  if (t.isTSStringKeyword(type)) return true;
  if (!t.isTSUnionType(type) && !t.isTSIntersectionType(type)) return false;
  return type.types.some(includesStringArm);
}

// Native specs are strings at runtime, including through Reanimated's declared factory type
export function widenAnimatedComponentBase(program: NodePath<Program>): void {
  program.traverse({
    TSMethodSignature(path) {
      if (!t.isIdentifier(path.node.key, { name: 'createAnimatedComponent' }))
        return;
      const [parameter] = path.node.parameters;
      if (
        !t.isIdentifier(parameter) ||
        !t.isTSTypeAnnotation(parameter.typeAnnotation)
      )
        return;
      const type = parameter.typeAnnotation.typeAnnotation;
      if (includesStringArm(type)) return;
      parameter.typeAnnotation.typeAnnotation = t.tsUnionType([
        type,
        t.tsStringKeyword(),
      ]);
    },
  });
}
