import type {
  File,
  FunctionDeclaration,
  Identifier,
  TSType,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  parseSource,
  resolveModule,
  someNode,
  traverse,
} from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';

function convertsDates(fn: FunctionDeclaration): boolean {
  const [input, rest] = fn.params;
  if (fn.typeParameters || !t.isIdentifier(input)) return false;
  if (!t.isRestElement(rest) || !t.isIdentifier(rest.argument)) return false;
  const [step] = fn.body.body;
  if (!t.isExpressionStatement(step) || !t.isCallExpression(step.expression))
    return false;
  if (
    !t.matchesPattern(step.expression.callee, `${rest.argument.name}.forEach`)
  )
    return false;
  const [callback] = step.expression.arguments;
  if (!t.isFunction(callback)) return false;
  const [key] = callback.params;
  return (
    t.isIdentifier(key) &&
    someNode(
      callback.body,
      node =>
        node.extra?.dateFields === input.name &&
        node.extra.dateIndex === key.name,
    )
  );
}

// Проверяем тело импортированной функции, т.к. имя вызова не доказывает мутацию дат
function importsConverter(
  scope: import('@babel/traverse').Scope,
  local: string,
  file: string,
  readFile: IReadFile,
): boolean {
  const binding = scope.getBinding(local)?.path;
  if (
    !binding?.isImportSpecifier() ||
    !binding.parentPath.isImportDeclaration()
  )
    return false;
  const { source } = binding.parentPath.node;
  if (!source.value.startsWith('.')) return false;
  const target = resolveModule(file, source.value);
  if (!target) return false;
  const name = importedNameOf(binding.node);
  const { body } = readFile(target).program;
  return body.some(
    statement =>
      t.isExportNamedDeclaration(statement) &&
      t.isFunctionDeclaration(statement.declaration) &&
      statement.declaration.id?.name === name &&
      convertsDates(statement.declaration),
  );
}

function narrowConvertedDates(
  fn: FunctionDeclaration,
  input: Identifier,
): void {
  const [, rest] = fn.params;
  const isProcedure = !fn.returnType && !fn.async && !fn.generator;
  if (!isProcedure || !t.isRestElement(rest)) return;
  const [signature] = parseSource(
    `function convert<const K extends string[]>(options: unknown, ...keys: K):
    asserts options is typeof options & {
      [P in K[number]]?: string extends P ? unknown : P extends { [I in keyof K]: [K[I]] extends [P] ? P : never }[number]
        ? typeof options extends infer T ? T extends unknown ? Exclude<T[P & keyof T], Date> : never : never
        : unknown
    } {}`,
    'convert.ts',
  ).program.body;
  if (!t.isFunctionDeclaration(signature)) return;
  const [, keys] = signature.params;
  if (!t.isRestElement(keys) || !t.isTSTypeAnnotation(signature.returnType))
    return;
  t.traverseFast(signature.returnType, node => {
    if (t.isIdentifier(node, { name: 'options' })) node.name = input.name;
  });
  fn.typeParameters = signature.typeParameters;
  rest.typeAnnotation = keys.typeAnnotation;
  fn.returnType = signature.returnType;
}

export function dateInputs(file: string, ast: File, readFile: IReadFile): void {
  let alias: Identifier | undefined;
  function dateInput(param: Identifier, keys: TSType): void {
    const annotation = param.typeAnnotation;
    if (!t.isTSTypeAnnotation(annotation)) return;
    if (!alias) {
      const [type] = parseSource(
        `type DateInput<T, Keys> = {
        [P in keyof T]: P extends Keys ? Date extends T[P] ? T[P] | number : T[P] : T[P]
      }`,
        'input.ts',
      ).program.body;
      if (!t.isTSTypeAliasDeclaration(type)) return;
      while (
        someNode(ast, node => t.isIdentifier(node, { name: type.id.name }))
      )
        type.id.name = `_${type.id.name}`;
      ast.program.body.push(type);
      alias = type.id;
    }
    const args = t.tsTypeParameterInstantiation([
      annotation.typeAnnotation,
      keys,
    ]);
    annotation.typeAnnotation = t.tsTypeReference(t.cloneNode(alias), args);
  }
  traverse(ast, {
    FunctionDeclaration(path) {
      if (!convertsDates(path.node)) return;
      const [input] = path.node.params;
      if (!t.isIdentifier(input)) return;
      dateInput(input, t.tsStringKeyword());
      narrowConvertedDates(path.node, input);
    },
    ClassMethod(path) {
      const { node, scope } = path;
      if (!node.static || node.typeParameters || node.params.length !== 1)
        return;
      const [input] = node.params;
      const [step] = node.body.body;
      if (
        !t.isIdentifier(input) ||
        !t.isExpressionStatement(step) ||
        !t.isCallExpression(step.expression)
      )
        return;
      const { callee, arguments: args } = step.expression;
      if (
        !t.isIdentifier(callee) ||
        !t.isIdentifier(args[0], { name: input.name })
      )
        return;
      const keys = args.slice(1).filter(key => t.isStringLiteral(key));
      if (!keys.length || keys.length !== args.length - 1) return;
      if (!importsConverter(scope, callee.name, file, readFile)) return;
      dateInput(input, t.tsUnionType(keys.map(key => t.tsLiteralType(key))));
      const annotation = input.typeAnnotation;
      if (!t.isTSTypeAnnotation(annotation)) return;
      const type = scope.generateUidIdentifier('Options');
      node.typeParameters = t.tsTypeParameterDeclaration([
        t.tsTypeParameter(annotation.typeAnnotation, null, type.name),
      ]);
      annotation.typeAnnotation = t.tsTypeReference(type);
    },
  });
}
