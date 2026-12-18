import type { NodePath, Scope } from '@babel/traverse';
import type { Expression, Program } from '@babel/types';
import { ENGINE } from '../../oracle/runtime-mock.ts';
import { babelTypes as t } from '../../source-graph.ts';
import { inputsOf } from '../angular/prop-names.ts';
import type { ITypeSource } from '../angular/prop-names.ts';
import { PortRefusal } from '../ledger.ts';
import { propsTypeOf } from './component.ts';
import type { IComponentInput } from './component.ts';
import { isNativeImport } from '../native-value-imports.ts';

export function requiredRestPropsOf(
  { fn }: IComponentInput,
  source: ITypeSource,
): ReadonlySet<string> | undefined {
  const [pattern] = fn.node.params;
  if (
    fn.node.typeParameters ||
    !t.isObjectPattern(pattern) ||
    !t.isRestElement(pattern.properties.at(-1))
  )
    return;
  const type = propsTypeOf(fn)?.typeAnnotation;
  if (!type) return;
  try {
    const inputs = inputsOf(type, source);
    return new Set(
      inputs.filter(({ isRequired }) => isRequired).map(({ name }) => name),
    );
  } catch (error) {
    if (!(error instanceof PortRefusal)) throw error;
    return undefined;
  }
}

function forwardsAssetSource(
  body: Expression,
  parameter: string,
  scope: Scope,
): boolean {
  if (!t.isCallExpression(body) || body.arguments.length !== 1) return false;
  const {
    callee,
    arguments: [argument],
  } = body;
  if (
    !t.isMemberExpression(callee, { computed: false }) ||
    !t.isIdentifier(callee.object)
  )
    return false;
  return (
    t.isIdentifier(callee.property, { name: 'resolveAssetSource' }) &&
    t.isIdentifier(argument, { name: parameter }) &&
    isNativeImport(scope, callee.object.name, 'Image')
  );
}

// RN's resolver already accepts an absent source, which a forwarding wrapper can hide from tsc
export function retargetAssetResolvers(program: NodePath<Program>): void {
  const resolver = program.scope.generateUidIdentifier('resolveImageSource');
  let isUsed = false;
  program.traverse({
    VariableDeclarator(path) {
      const fn = path.get('init');
      if (
        !fn.isArrowFunctionExpression() ||
        fn.node.async ||
        fn.node.params.length !== 1
      )
        return;
      if (!path.parentPath.isVariableDeclaration({ kind: 'const' })) return;
      const [parameter] = fn.node.params;
      if (
        !t.isIdentifier(parameter) ||
        !t.isTSTypeAnnotation(parameter.typeAnnotation)
      )
        return;
      const type = parameter.typeAnnotation.typeAnnotation;
      if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return;
      if (!isNativeImport(fn.scope, type.typeName.name, 'ImageSourcePropType'))
        return;
      const { body } = fn.node;
      if (
        !t.isExpression(body) ||
        !forwardsAssetSource(body, parameter.name, fn.scope)
      )
        return;
      fn.replaceWith(t.cloneNode(resolver));
      isUsed = true;
    },
  });
  if (!isUsed) return;
  const specifier = t.importSpecifier(
    resolver,
    t.identifier('resolveImageSource'),
  );
  program.unshiftContainer(
    'body',
    t.importDeclaration([specifier], t.stringLiteral(ENGINE)),
  );
}
