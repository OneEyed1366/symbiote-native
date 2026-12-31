import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';
import { DEFAULT_EXPORT } from '../source-graph.ts';
import {
  inheritedErrorNameMatches,
  publicFieldType,
} from './public-field-type.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';

export function parse(path: string, code: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
}

function instanceMembers(
  node: ts.ClassDeclaration,
): Map<string, ts.PropertyDeclaration | ts.MethodDeclaration> {
  const members = new Map<
    string,
    ts.PropertyDeclaration | ts.MethodDeclaration
  >();
  const excluded =
    ts.ModifierFlags.Static |
    ts.ModifierFlags.Private |
    ts.ModifierFlags.Protected;
  for (const member of node.members) {
    if (!ts.isPropertyDeclaration(member) && !ts.isMethodDeclaration(member))
      continue;
    if (
      !ts.isIdentifier(member.name) ||
      ts.getCombinedModifierFlags(member) & excluded
    )
      continue;
    if (
      ts.isPropertyDeclaration(member) &&
      (member.questionToken || member.initializer)
    )
      continue;
    members.set(member.name.text, member);
  }
  return members;
}

function classFieldTypes(
  node: ts.ClassDeclaration,
  publicClass: ts.ClassDeclaration,
): Map<string, ts.TypeNode> {
  const fields = instanceMembers(node);
  const declared = instanceMembers(publicClass);
  const types = new Map<string, ts.TypeNode>();
  const constructor = node.members.find(ts.isConstructorDeclaration);
  for (const statement of constructor?.body?.statements ?? []) {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isBinaryExpression(statement.expression)
    )
      continue;
    const { left, right, operatorToken } = statement.expression;
    if (
      operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
      !ts.isPropertyAccessExpression(left)
    )
      continue;
    if (left.expression.kind !== ts.SyntaxKind.ThisKeyword) continue;
    const name = left.name.text;
    const type = publicFieldType(fields.get(name), declared.get(name), right);
    if (type) types.set(name, type);
    else types.delete(name);
  }
  return types;
}

const ERROR_NAME_PROP = 'name';

function isThisNameAssignment(node: ts.Node): node is ts.BinaryExpression {
  if (
    !ts.isBinaryExpression(node) ||
    node.operatorToken.kind !== ts.SyntaxKind.EqualsToken
  )
    return false;
  if (!ts.isPropertyAccessExpression(node.left)) return false;
  return (
    node.left.expression.kind === ts.SyntaxKind.ThisKeyword &&
    node.left.name.text === ERROR_NAME_PROP
  );
}

function containsThisNameWrite(node: ts.Node): boolean {
  if (isThisNameAssignment(node)) return true;
  return ts.forEachChild(node, containsThisNameWrite) === true;
}

function shouldDeclareErrorName(
  node: ts.ClassDeclaration,
  declared: Map<string, ts.PropertyDeclaration | ts.MethodDeclaration>,
  source: ts.SourceFile,
): boolean {
  const isErrorSubclass = (node.heritageClauses ?? []).some(
    clause =>
      clause.token === ts.SyntaxKind.ExtendsKeyword &&
      clause.types.some(
        type =>
          ts.isIdentifier(type.expression) && type.expression.text === 'Error',
      ),
  );
  const hasOwnName = node.members.some(
    member =>
      member.name !== undefined &&
      ts.isIdentifier(member.name) &&
      member.name.text === ERROR_NAME_PROP,
  );
  if (!isErrorSubclass || hasOwnName) return false;
  const constructor = node.members.find(ts.isConstructorDeclaration);
  const statements = constructor?.body?.statements;
  if (!statements) return false;
  const shadowed = new Set(
    constructor.parameters.flatMap(param =>
      ts.isIdentifier(param.name) ? [param.name.text] : [],
    ),
  );
  let matched = false;
  for (const statement of statements) {
    if (
      ts.isExpressionStatement(statement) &&
      isThisNameAssignment(statement.expression)
    ) {
      matched = inheritedErrorNameMatches(
        declared.get(ERROR_NAME_PROP),
        statement.expression.right,
        source,
        shadowed,
      );
      if (!matched) return false;
      continue;
    }
    if (containsThisNameWrite(statement)) return false;
  }
  if (!matched) return false;
  return !node.members.some(
    member => member !== constructor && containsThisNameWrite(member),
  );
}

function rewriteClass(
  file: IPortedFile,
  className: string,
  declaration: string,
  publicClass: ts.ClassDeclaration,
): void {
  if (file.moduleCode === null || !publicClass.name) return;
  const source = parse(file.outPath, file.moduleCode);
  const classes = source.statements.filter(ts.isClassDeclaration);
  const value = source.statements.find(ts.isExportAssignment)?.expression;
  const node = classes.find(candidate => {
    if (className !== DEFAULT_EXPORT) return candidate.name?.text === className;
    if (value && ts.isIdentifier(value))
      return candidate.name?.text === value.text;
    return ts.getCombinedModifierFlags(candidate) & ts.ModifierFlags.Default;
  });
  if (!node) return;
  let specifier = relative(dirname(file.outPath), declaration).replace(
    /\.d\.ts$/,
    '',
  );
  if (!specifier.startsWith('.')) specifier = `./${specifier}`;
  const fields = classFieldTypes(node, publicClass);
  for (const [name, type] of [...fields].sort((a, b) => b[1].pos - a[1].pos)) {
    const text = `import('${specifier}').${publicClass.name.text}['${name}']`;
    file.moduleCode =
      file.moduleCode.slice(0, type.getStart(source)) +
      text +
      file.moduleCode.slice(type.end);
  }
  if (shouldDeclareErrorName(node, instanceMembers(publicClass), source)) {
    const openBrace = node.getStart(source) + node.getText(source).indexOf('{');
    const insertion = `\n  declare name: import('${specifier}').${publicClass.name.text}['name'];`;
    file.moduleCode =
      file.moduleCode.slice(0, openBrace + 1) +
      insertion +
      file.moduleCode.slice(openBrace + 1);
  }
}

function reconcileExport(
  statement: ts.Statement,
  declaration: IPortedFile,
  classes: ts.ClassDeclaration[],
  context: { files: IPortedFile[]; root: string },
): void {
  if (
    !ts.isExportDeclaration(statement) ||
    !statement.moduleSpecifier ||
    !ts.isStringLiteral(statement.moduleSpecifier)
  )
    return;
  if (!statement.exportClause || !ts.isNamedExports(statement.exportClause))
    return;
  const entryPath = declaration.outPath.replace(
    /\.public-types\.d\.ts$/,
    '.ts',
  );
  const path = join(dirname(entryPath), `${statement.moduleSpecifier.text}.ts`);
  const file = context.files.find(item => item.outPath === path);
  const original = join(context.root, path.replace(/\.ts$/, '.js'));
  if (
    !file ||
    !existsSync(original) ||
    !/@flow\b/.test(readFileSync(original, 'utf8'))
  )
    return;
  for (const element of statement.exportClause.elements) {
    const name = element.name.text;
    const declared = classes.find(node => node.name?.text === name);
    if (!declared) continue;
    rewriteClass(
      file,
      element.propertyName?.text ?? name,
      declaration.outPath,
      declared,
    );
  }
}

export function reconcilePublicClassFields(
  files: IPortedFile[],
  root: string,
): void {
  for (const declaration of files) {
    if (
      !declaration.outPath.endsWith('.public-types.d.ts') ||
      declaration.moduleCode === null
    )
      continue;
    const entryPath = declaration.outPath.replace(
      /\.public-types\.d\.ts$/,
      '.ts',
    );
    const entry = files.find(file => file.outPath === entryPath);
    if (!entry?.moduleCode) continue;
    const classes = parse(
      declaration.outPath,
      declaration.moduleCode,
    ).statements.filter(ts.isClassDeclaration);
    for (const statement of parse(entry.outPath, entry.moduleCode).statements) {
      reconcileExport(statement, declaration, classes, { files, root });
    }
  }
}
