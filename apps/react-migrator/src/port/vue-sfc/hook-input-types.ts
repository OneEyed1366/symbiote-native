import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  Program,
  TSDeclareFunction,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isLocalTypeReference } from '../open-types.ts';
import { isHookName } from '../react-shapes.ts';

function recordHookParams(
  path: NodePath<IFunction | TSDeclareFunction>,
  name: string,
  names: Set<string>,
): void {
  const isHook = isHookName(name);
  for (const param of path.get('params')) {
    const annotation = param.get('typeAnnotation');
    if (Array.isArray(annotation) || !annotation.isTSTypeAnnotation()) continue;
    annotation.traverse({
      TSTypeReference(reference) {
        if (
          !isHook &&
          !reference.findParent(parent => parent.isTSPropertySignature())
        )
          return;
        const { typeName } = reference.node;
        if (
          t.isIdentifier(typeName) &&
          !isLocalTypeReference(reference.get('typeName'))
        )
          names.add(typeName.name);
      },
    });
  }
}

// Collect before parameter rewriting wraps types in the target's reactive getter
export function hookInputTypes(
  program: NodePath<Program>,
): ReadonlySet<string> {
  const names = new Set<string>();
  program.traverse({
    Function(path) {
      const parent = path.parentPath;
      const declared = path.isFunctionDeclaration() ? path.node.id : null;
      const id = parent?.isVariableDeclarator() ? parent.node.id : declared;
      if (t.isIdentifier(id)) recordHookParams(path, id.name, names);
      path.skip();
    },
    TSDeclareFunction(path) {
      recordHookParams(path, path.node.id?.name ?? '', names);
    },
  });
  return names;
}
