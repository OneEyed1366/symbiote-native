import type { NodePath } from '@babel/traverse';
import type { ObjectProperty, Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { restoreSolidClassStatics } from '../solid/class-statics.ts';
import { PORT_TARGET } from '../targets.ts';
import { sfcFileName } from './sfc-imports.ts';
import type { IFileScope } from './sites.ts';

function importSfcClass(scope: IFileScope, name: string): void {
  const { run, state, outPath } = scope;
  const source = `./${sfcFileName(name, outPath, state.sfcExtension)}`;
  const exports = run.program
    .get('body')
    .filter(
      path =>
        path.isExportNamedDeclaration() && path.node.source?.value === source,
    );
  if (!exports.length) return;
  run.program.unshiftContainer(
    'body',
    t.importDeclaration(
      [t.importDefaultSpecifier(t.identifier(name))],
      t.stringLiteral(source),
    ),
  );
  for (const path of exports) {
    if (!path.isExportNamedDeclaration()) continue;
    path.node.source = null;
    for (const specifier of path.node.specifiers) {
      if (t.isExportSpecifier(specifier)) specifier.local = t.identifier(name);
    }
  }
}

// Keep declaration placement apart from export rewrites so initialization stays visible
function takeStaticDeclarations(
  program: NodePath<Program>,
  properties: ObjectProperty[],
) {
  return properties.flatMap(property => {
    if (!t.isIdentifier(property.value)) return [];
    const binding = program.scope.getBinding(property.value.name)?.path;
    const statement = binding?.isVariableDeclarator()
      ? binding.parentPath
      : null;
    if (
      !statement?.isVariableDeclaration() ||
      statement.node.declarations.length !== 1
    )
      return [];
    const node = statement.node;
    statement.remove();
    return [node];
  });
}
function staticAssignments(program: NodePath<Program>, name: string) {
  return program.get('body').filter(path => {
    if (!path.isExpressionStatement()) return false;
    const expr = path.node.expression;
    return (
      t.isAssignmentExpression(expr) &&
      t.isMemberExpression(expr.left) &&
      t.isIdentifier(expr.left.object, { name }) &&
      t.isIdentifier(expr.left.property) &&
      t.isIdentifier(expr.right, {
        name: `_${name}_${expr.left.property.name}`,
      })
    );
  });
}
function redirectExports(
  program: NodePath<Program>,
  internal: string,
  name: string,
): void {
  for (const path of program.get('body')) {
    if (path.isExportNamedDeclaration() && !path.node.source) {
      path.node.specifiers.forEach(specifier => {
        if (!t.isExportSpecifier(specifier)) return;
        if (t.isIdentifier(specifier.local, { name: internal }))
          specifier.local = t.identifier(name);
      });
      continue;
    }
    if (!path.isExportDefaultDeclaration()) continue;
    if (!t.isIdentifier(path.node.declaration, { name: internal })) continue;
    path.remove();
    program.pushContainer(
      'body',
      t.exportDefaultDeclaration(t.identifier(name)),
    );
  }
}
function attachStatics(scope: IFileScope, name: string): void {
  const { program } = scope.run;
  const assignments = staticAssignments(program, name);
  if (!assignments.length) return;
  const properties = assignments.flatMap(path => {
    if (
      !path.isExpressionStatement() ||
      !t.isAssignmentExpression(path.node.expression)
    )
      return [];
    const { left, right } = path.node.expression;
    if (
      !t.isMemberExpression(left) ||
      !t.isIdentifier(left.property) ||
      !t.isExpression(right)
    )
      return [];
    return [t.objectProperty(t.cloneNode(left.property), t.cloneNode(right))];
  });
  const owner = program.scope.getBinding(name)?.path;
  const declaration = owner?.isVariableDeclarator()
    ? owner.parentPath
    : owner?.parentPath;
  const anchor = declaration?.parentPath?.isExportNamedDeclaration()
    ? declaration.parentPath
    : declaration;
  const statics = takeStaticDeclarations(program, properties);
  const internal = program.scope.generateUid(name);
  program.scope.rename(name, internal);
  for (const path of assignments) path.remove();
  const combined = t.variableDeclaration('const', [
    t.variableDeclarator(
      t.identifier(name),
      t.callExpression(
        t.memberExpression(t.identifier('Object'), t.identifier('assign')),
        [t.identifier(internal), t.objectExpression(properties)],
      ),
    ),
  ]);
  if (anchor?.isStatement()) anchor.insertAfter([...statics, combined]);
  else program.pushContainer('body', [...statics, combined]);
  redirectExports(program, internal, name);
}

export function restoreVueClassStatics(scope: IFileScope): void {
  const { run, state } = scope;
  const isSfc =
    state.target === PORT_TARGET.vueSfc || state.target === PORT_TARGET.svelte;
  if (!isSfc && state.target !== PORT_TARGET.vueTsx) return;
  if (isSfc) {
    run.program.scope.crawl();
    const locals = Object.keys(run.program.scope.bindings);
    for (const site of run.components) {
      if (locals.some(name => name.startsWith(`_${site.name}_`)))
        importSfcClass(scope, site.name);
    }
  }
  restoreSolidClassStatics(run.program, run.file, state.readFile);
  run.program.scope.crawl();
  for (const site of run.components) attachStatics(scope, site.name);
}
