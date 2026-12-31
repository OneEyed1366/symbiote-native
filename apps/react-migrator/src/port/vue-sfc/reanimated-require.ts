import type { NodePath } from '@babel/traverse';
import type { Program, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  REANIMATED_MODULE,
  REANIMATED_PACKAGE,
} from '../reanimated-package.ts';
import { aliasType } from '../flow-native-options.ts';
import { PORT_TARGET, type IPortTarget } from '../targets.ts';

function retargetFactoryType(
  alias: TSType | undefined,
  destination: string,
): void {
  if (!t.isTSTypeLiteral(alias)) return;
  const defaultProp = alias.members.find(
    member =>
      t.isTSPropertySignature(member) &&
      t.isIdentifier(member.key, { name: 'default' }),
  );
  const defaultObject = t.isTSPropertySignature(defaultProp)
    ? defaultProp.typeAnnotation?.typeAnnotation
    : undefined;
  const object = t.isTSTypeLiteral(defaultObject) ? defaultObject : alias;
  const index = object.members.findIndex(
    member =>
      t.isTSMethodSignature(member) &&
      t.isIdentifier(member.key, { name: 'createAnimatedComponent' }),
  );
  if (index < 0) return;
  const factory = t.tsImportType(
    t.stringLiteral(destination),
    object === alias
      ? t.identifier('createAnimatedComponent')
      : t.tsQualifiedName(
          t.identifier('default'),
          t.identifier('createAnimatedComponent'),
        ),
  );
  object.members[index] = t.tsPropertySignature(
    t.identifier('createAnimatedComponent'),
    t.tsTypeAnnotation(t.tsTypeQuery(factory)),
  );
}

export function retargetVueReanimatedRequire(
  program: NodePath<Program>,
  target: IPortTarget,
): void {
  if (
    target !== PORT_TARGET.vueSfc &&
    target !== PORT_TARGET.vueTsx &&
    target !== PORT_TARGET.svelte
  )
    return;
  const destination = REANIMATED_PACKAGE.get(target);
  if (!destination) return;
  program.traverse({
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      if (
        !t.isIdentifier(callee, { name: 'require' }) ||
        path.scope.getBinding('require')
      )
        return;
      if (
        args.length !== 1 ||
        !t.isStringLiteral(args[0], { value: REANIMATED_MODULE })
      )
        return;
      args[0] = t.stringLiteral(destination);
      const assertion = path.parentPath;
      if (
        !assertion.isTSAsExpression() ||
        !t.isTSTypeReference(assertion.node.typeAnnotation)
      )
        return;
      const name = assertion.node.typeAnnotation.typeName;
      if (!t.isIdentifier(name)) return;
      retargetFactoryType(aliasType(program.node, name.name), destination);
    },
  });
}
