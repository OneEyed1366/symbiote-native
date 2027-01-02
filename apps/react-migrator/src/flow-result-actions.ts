import type { NodePath } from '@babel/traverse';
import type { SwitchStatement, TSType } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

function importedCases({ node, scope }: NodePath<SwitchStatement>): TSType[] {
  const cases: TSType[] = [];
  for (const { test } of node.cases) {
    if (!test) continue;
    if (
      !t.isIdentifier(test) ||
      !scope.getBinding(test.name)?.path.isImportSpecifier()
    )
      return [];
    cases.push(t.tsTypeQuery(t.cloneNode(test)));
  }
  return cases;
}

function awaitedField(path: NodePath<SwitchStatement>) {
  const { discriminant } = path.node;
  if (!t.isIdentifier(discriminant)) return;
  const binding = path.scope.getBinding(discriminant.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return;
  const declaration = binding.path.parentPath;
  if (
    declaration.node !== path.getPrevSibling().node ||
    !declaration.isVariableDeclaration()
  )
    return;
  if (declaration.node.declarations.length !== 1) return;
  const { id, init } = binding.path.node;
  if (!t.isObjectPattern(id) || id.typeAnnotation || !t.isAwaitExpression(init))
    return;
  const field = id.properties.find(
    prop =>
      t.isObjectProperty(prop) &&
      t.isIdentifier(prop.value, { name: discriminant.name }),
  );
  if (
    !t.isObjectProperty(field) ||
    field.computed ||
    !t.isIdentifier(field.key)
  )
    return;
  return { declaration, variable: binding.path.node, init, field: field.key };
}

// Уточняем тип до деструктуризации, т.к. на самом поле TypeScript сужает его обратно
export function typeResultActions(path: NodePath<SwitchStatement>): void {
  const match = awaitedField(path);
  if (!match) return;
  const cases = importedCases(path);
  if (!cases.length) return;
  const { declaration, variable, init, field } = match;
  const raw = path.scope.generateUidIdentifier('response');
  const result = path.scope.generateUidIdentifier('result');
  const key = t.tsLiteralType(t.stringLiteral(field.name));
  const source = t.tsTypeQuery(t.cloneNode(raw));
  const original = t.tsIndexedAccessType(source, key);
  const actions = t.tsUnionType([original, ...cases]);
  const member = t.tsPropertySignature(
    t.cloneNode(field),
    t.tsTypeAnnotation(actions),
  );
  const args = t.tsTypeParameterInstantiation([
    t.cloneNode(source),
    t.cloneNode(key),
  ]);
  const rest = t.tsTypeReference(t.identifier('Omit'), args);
  const extended = t.tsIntersectionType([rest, t.tsTypeLiteral([member])]);
  variable.init = t.cloneNode(result);
  result.typeAnnotation = t.tsTypeAnnotation(
    t.tsConditionalType(actions, t.cloneNode(original), source, extended),
  );
  declaration.insertBefore([
    t.variableDeclaration('const', [t.variableDeclarator(raw, init)]),
    t.variableDeclaration('const', [
      t.variableDeclarator(result, t.cloneNode(raw)),
    ]),
  ]);
}
