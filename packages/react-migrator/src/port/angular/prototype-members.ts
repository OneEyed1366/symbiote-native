import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  ClassProperty,
  FunctionDeclaration,
  Identifier,
  Program,
  Statement,
} from '@babel/types';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';
import { namesIn } from '../vue-sfc/memo-deps.ts';

function classOf(statement: Statement): ClassDeclaration | null {
  const node =
    t.isExportNamedDeclaration(statement) ||
    t.isExportDefaultDeclaration(statement)
      ? statement.declaration
      : statement;
  return t.isClassDeclaration(node) ? node : null;
}

function contextProvider(field: ClassProperty): Identifier | null {
  if (!t.isIdentifier(field.key, { name: 'context' })) return null;
  const type = field.typeAnnotation;
  if (!t.isTSTypeAnnotation(type) || !t.isTSTypeReference(type.typeAnnotation))
    return null;
  const ref = type.typeAnnotation;
  if (
    !t.isTSQualifiedName(ref.typeName) ||
    !t.isIdentifier(ref.typeName.right, { name: 'ContextType' })
  )
    return null;
  const [arg] = ref.typeParameters?.params ?? [];
  return t.isTSTypeQuery(arg) && t.isIdentifier(arg.exprName)
    ? arg.exprName
    : null;
}

function restoreContext(
  cls: ClassDeclaration,
  field: ClassProperty,
): ClassProperty {
  const provider = contextProvider(field);
  if (!provider) return field;
  const getter = t.classMethod(
    'get',
    t.identifier('context'),
    [],
    t.blockStatement([
      t.returnStatement(
        t.callExpression(
          t.memberExpression(
            t.thisExpression(),
            t.identifier('_portedContext'),
          ),
          [],
        ),
      ),
    ]),
  );
  const read = t.callExpression(
    t.memberExpression(t.cloneNode(provider), t.identifier('read')),
    [],
  );
  cls.body.body.unshift(
    t.classProperty(t.identifier('_portedContext'), read),
    getter,
  );
  const result = t.cloneNode(field, true);
  const readType = t.tsTypeQuery(
    t.tsQualifiedName(t.cloneNode(provider), t.identifier('read')),
  );
  const signalType = t.tsTypeReference(
    t.identifier('ReturnType'),
    t.tsTypeParameterInstantiation([readType]),
  );
  result.typeAnnotation = t.tsTypeAnnotation(
    t.tsTypeReference(
      t.identifier('ReturnType'),
      t.tsTypeParameterInstantiation([signalType]),
    ),
  );
  return result;
}

function restoreClass(
  cls: ClassDeclaration,
  setup: FunctionDeclaration,
  fields: ClassProperty[],
): void {
  if (!cls.id) return;
  const typedFields = fields.map(field => restoreContext(cls, field));
  const fieldNames = new Set<string>();
  for (const field of fields) {
    if (!t.isIdentifier(field.key) || contextProvider(field)) continue;
    const copy = t.cloneNode(field, true);
    copy.definite = false;
    copy.declare = true;
    cls.body.body.unshift(copy);
    fieldNames.add(field.key.name);
  }
  for (const item of setup.body.body) {
    if (!t.isVariableDeclaration(item)) continue;
    for (const decl of item.declarations) {
      if (!t.isIdentifier(decl.id) || !fieldNames.has(decl.id.name)) continue;
      if (
        !t.isTSAsExpression(decl.init) ||
        !t.isTSNeverKeyword(decl.init.typeAnnotation)
      )
        continue;
      const member = t.memberExpression(
        t.thisExpression(),
        t.identifier(decl.id.name),
      );
      decl.init = t.callExpression(
        t.memberExpression(member, t.identifier('bind')),
        [t.thisExpression()],
      );
    }
  }
  const self = t.identifier('this');
  const members = typedFields.flatMap(field => {
    if (
      !t.isIdentifier(field.key) ||
      !t.isTSTypeAnnotation(field.typeAnnotation)
    )
      return [];
    return [
      t.tsPropertySignature(
        t.cloneNode(field.key),
        t.cloneNode(field.typeAnnotation, true),
      ),
    ];
  });
  self.typeAnnotation = t.tsTypeAnnotation(t.tsTypeLiteral(members));
  setup.params.unshift(self);
}

function restoreFieldImports(
  program: NodePath<Program>,
  upstream: Program,
  fields: ClassProperty[],
): void {
  const names = new Set<string>();
  for (const field of fields) {
    if (!field.typeAnnotation) continue;
    for (const name of namesIn(field.typeAnnotation)) names.add(name);
  }
  const present = new Set(
    program.node.body.flatMap(statement =>
      t.isImportDeclaration(statement)
        ? statement.specifiers.map(specifier => specifier.local.name)
        : [],
    ),
  );
  for (const statement of upstream.body) {
    if (!t.isImportDeclaration(statement)) continue;
    const missing = statement.specifiers.filter(
      specifier =>
        names.has(specifier.local.name) && !present.has(specifier.local.name),
    );
    if (!missing.length) continue;
    const specifiers = missing.map(specifier => {
      const copy = t.cloneNode(specifier, true);
      if (t.isImportSpecifier(copy)) copy.importKind = null;
      return copy;
    });
    const restored = t.importDeclaration(
      specifiers,
      t.cloneNode(statement.source),
    );
    restored.importKind = 'type';
    program.node.body.unshift(restored);
    for (const specifier of missing) present.add(specifier.local.name);
  }
}

export function restorePrototypeMembers(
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
  const originals = new Map(
    upstream.body.flatMap(statement => {
      const cls = classOf(statement);
      if (!cls?.id) return [];
      const fields = cls.body.body.filter(
        (member): member is ClassProperty =>
          t.isClassProperty(member) &&
          member.definite === true &&
          member.value == null &&
          t.isIdentifier(member.key) &&
          t.isTSTypeAnnotation(member.typeAnnotation),
      );
      return [[cls.id.name, fields] as const];
    }),
  );
  const restored: ClassProperty[] = [];
  for (const statement of program.node.body) {
    const cls = classOf(statement);
    if (!cls?.id || !t.isIdentifier(cls.superClass, { name: 'PortedElement' }))
      continue;
    const fields = originals.get(cls.id.name);
    if (!fields?.length) continue;
    const setup = program.node.body.find(
      node =>
        t.isFunctionDeclaration(node) &&
        node.id?.name === `setup${cls.id?.name}`,
    );
    if (t.isFunctionDeclaration(setup)) {
      restoreClass(cls, setup, fields);
      restored.push(...fields);
    }
  }
  restoreFieldImports(program, upstream, restored);
}
