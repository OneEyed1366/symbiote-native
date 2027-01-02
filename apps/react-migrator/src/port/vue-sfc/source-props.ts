import type { NodePath, Scope } from '@babel/traverse';
import type { Expression, Identifier, Program } from '@babel/types';
import { ENGINE } from '../../oracle/runtime-mock.ts';
import { babelTypes as t } from '../../source-graph.ts';
import { inputsOf } from '../angular/prop-names.ts';
import type { ITypeSource } from '../angular/prop-names.ts';
import { PortRefusal } from '../ledger.ts';
import { CHILDREN_PROP, propsTypeOf } from './component.ts';
import type { IComponentInput } from './component.ts';
import { isNativeImport } from '../native-value-imports.ts';

export function indexedScrollPropsOf(
  { fn }: Pick<IComponentInput, 'fn'>,
  source: ITypeSource,
): ReadonlyMap<string, boolean> | undefined {
  const type = propsTypeOf(fn)?.typeAnnotation;
  if (!type || fn.node.typeParameters) return;
  const hasScrollType = source
    .readFile(source.file)
    .program.body.some(
      statement =>
        t.isImportDeclaration(statement) &&
        statement.source.value === 'react-native' &&
        statement.specifiers.some(
          specifier =>
            t.isImportSpecifier(specifier) &&
            t.isIdentifier(specifier.imported, { name: 'ScrollViewProps' }),
        ),
    );
  if (!hasScrollType) return;
  try {
    const members = inputsOf(type, source);
    if (!members.some(member => member.name === 'refreshControl')) return;
    return new Map(
      members
        .filter(member => member.name !== CHILDREN_PROP)
        .map(member => [member.name, member.isRequired]),
    );
  } catch (error) {
    if (!(error instanceof PortRefusal)) throw error;
  }
}

export function declaredPropsOf(
  { fn }: Pick<IComponentInput, 'fn'>,
  source: ITypeSource,
): ReadonlyMap<string, boolean> | undefined {
  if (!fn.node.typeParameters) return;
  const type = propsTypeOf(fn)?.typeAnnotation;
  if (!type) return;
  try {
    const members = inputsOf(type, source);
    return new Map(members.map(member => [member.name, member.isRequired]));
  } catch (error) {
    if (!(error instanceof PortRefusal)) throw error;
  }
}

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

export function commonUnionPropsOf(
  { fn }: Pick<IComponentInput, 'fn'>,
  source: ITypeSource,
): ReadonlyMap<string, boolean> | undefined {
  const type = propsTypeOf(fn)?.typeAnnotation;
  if (!fn.node.typeParameters || !t.isTSUnionType(type)) return;
  try {
    const members = inputsOf(type, source, { commonUnion: true });
    return new Map(members.map(({ name, isRequired }) => [name, isRequired]));
  } catch (error) {
    if (!(error instanceof PortRefusal)) throw error;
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

function importAssetResolver(program: NodePath<Program>): Identifier {
  for (const statement of program.node.body) {
    if (!t.isImportDeclaration(statement) || statement.source.value !== ENGINE)
      continue;
    const existing = statement.specifiers.find(
      specifier =>
        t.isImportSpecifier(specifier) &&
        t.isIdentifier(specifier.imported, { name: 'resolveAssetSource' }),
    );
    if (existing) return t.identifier(existing.local.name);
  }
  const resolver = program.scope.generateUidIdentifier('resolveImageSource');
  const specifier = t.importSpecifier(
    resolver,
    t.identifier('resolveAssetSource'),
  );
  program.unshiftContainer(
    'body',
    t.importDeclaration([specifier], t.stringLiteral(ENGINE)),
  );
  return resolver;
}

// Kept apart so the traversal stays readable: one declarator rewrite per call
function retargetAssetResolver(
  path: NodePath,
  program: NodePath<Program>,
): void {
  const fn = path.get('init');
  if (
    !fn.isArrowFunctionExpression() ||
    fn.node.async ||
    fn.node.params.length !== 1
  )
    return;
  if (!path.parentPath?.isVariableDeclaration({ kind: 'const' })) return;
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
  const resolver = importAssetResolver(program);
  fn.replaceWith(t.cloneNode(resolver));
}

// RN's resolver already accepts an absent source, which a forwarding wrapper can hide from tsc
export function retargetAssetResolvers(program: NodePath<Program>): void {
  program.traverse({
    VariableDeclarator(path) {
      retargetAssetResolver(path, program);
    },
  });
}
