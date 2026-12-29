import type { NodePath } from '@babel/traverse';
import type {
  ClassMethod,
  File,
  Program,
  TSType,
  TSTypeElement,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
  traverse,
  type IReadFile,
} from '../source-graph.ts';
import { singleArgument } from './flow-rejections.ts';
import { isNativeImport } from './native-value-imports.ts';

function isModuleBase(path: NodePath, name: string): boolean {
  if (isNativeImport(path.scope, name, 'TurboModule')) return true;
  const binding = path.scope.getBinding(name)?.path;
  if (
    !binding?.isImportSpecifier() ||
    !binding.parentPath.isImportDeclaration()
  )
    return false;
  const { source } = binding.parentPath.node;
  return (
    importedNameOf(binding.node) === 'TurboModule' &&
    source.value === 'react-native/Libraries/TurboModule/RCTExport'
  );
}

export function findTypeDeclaration(program: Program, name: string) {
  for (const statement of program.body) {
    const decl = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (
      (t.isTSTypeAliasDeclaration(decl) || t.isTSInterfaceDeclaration(decl)) &&
      decl.id.name === name
    ) {
      return decl;
    }
  }
}

export function aliasType(program: Program, name: string) {
  const decl = findTypeDeclaration(program, name);
  return t.isTSTypeAliasDeclaration(decl) ? decl.typeAnnotation : undefined;
}

export function argumentFields(
  type: TSType,
  program: Program,
  seen = new Set<string>(),
): TSTypeElement[] {
  if (t.isTSTypeLiteral(type)) return type.members;
  if (t.isTSIntersectionType(type))
    return type.types.flatMap(part => argumentFields(part, program, seen));
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return [];
  const { name } = type.typeName;
  const [inner] = type.typeParameters?.params ?? [];
  if (name === 'Readonly' && inner) return argumentFields(inner, program, seen);
  if (seen.has(name)) return [];
  seen.add(name);
  const alias = aliasType(program, name);
  return alias ? argumentFields(alias, program, seen) : [];
}

function forwardedOptions(path: NodePath<ClassMethod>) {
  const { params, body } = path.node;
  const [input] = params;
  if (!path.node.static || params.length !== 1 || !t.isIdentifier(input))
    return;
  if (!t.isTSTypeAnnotation(input.typeAnnotation)) return;
  const type = input.typeAnnotation.typeAnnotation;
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return;
  const last = body.body.at(-1);
  if (!t.isReturnStatement(last) || !t.isCallExpression(last.argument)) return;
  const { callee, arguments: args } = last.argument;
  if (args.length !== 1 || !t.isIdentifier(args[0], { name: input.name }))
    return;
  if (
    !t.isMemberExpression(callee, { computed: false }) ||
    !t.isIdentifier(callee.property)
  )
    return;
  if (t.isIdentifier(callee.object))
    return {
      owner: callee.object.name,
      method: callee.property.name,
      type: type.typeName.name,
    };
}

function nullableFields(type: TSType, program: Program): string[] {
  return argumentFields(type, program).flatMap(member => {
    if (
      !t.isTSPropertySignature(member) ||
      !member.optional ||
      !t.isIdentifier(member.key)
    )
      return [];
    const field = member.typeAnnotation?.typeAnnotation;
    const value =
      t.isTSTypeReference(field) && t.isIdentifier(field.typeName)
        ? aliasType(program, field.typeName.name)
        : field;
    return t.isTSUnionType(value) &&
      value.types.some(part => t.isTSNullKeyword(part))
      ? [member.key.name]
      : [];
  });
}

// У методов бывает общий тип опций, поэтому расширяем только параметр получателя
function acceptNull(
  member: TSTypeElement,
  program: Program,
  names: Set<string>,
): void {
  const param = singleArgument(member);
  if (!param) return;
  const original = param.typeAnnotation;
  const fields = argumentFields(original, program);
  const changed: TSType[] = [];
  for (const field of fields) {
    if (
      !t.isTSPropertySignature(field) ||
      !field.optional ||
      !t.isIdentifier(field.key)
    )
      continue;
    if (names.has(field.key.name))
      changed.push(t.tsLiteralType(t.stringLiteral(field.key.name)));
  }
  if (!changed.length) return;
  const key = t.tsTypeParameter(
    t.tsTypeOperator(t.cloneNode(original), 'keyof'),
    null,
    'P',
  );
  const value = t.tsIndexedAccessType(
    original,
    t.tsTypeReference(t.identifier('P')),
  );
  const nullable = t.tsUnionType([t.cloneNode(value), t.tsNullKeyword()]);
  const selected = t.tsConditionalType(
    t.tsTypeReference(t.identifier('P')),
    t.tsUnionType(changed),
    nullable,
    value,
  );
  param.typeAnnotation = t.tsMappedType(key, selected);
}

function recordForwardedField(
  file: string,
  path: NodePath<ClassMethod>,
  readFile: IReadFile,
  fields: Map<string, Set<string>>,
): void {
  const forwarded = forwardedOptions(path);
  if (!forwarded) return;
  const owner = path.scope.getBinding(forwarded.owner)?.path;
  const binding = path.scope.getBinding(forwarded.type)?.path;
  if (
    !owner?.isImportDefaultSpecifier() ||
    !owner.parentPath.isImportDeclaration()
  )
    return;
  if (
    !binding?.isImportSpecifier() ||
    !binding.parentPath.isImportDeclaration()
  )
    return;
  const module = owner.parentPath.node;
  const { source } = binding.parentPath.node;
  const target = resolveModule(file, module.source.value);
  const origin = resolveModule(file, source.value);
  if (!target || !origin) return;
  const type = t.tsTypeReference(t.identifier(importedNameOf(binding.node)));
  const names = nullableFields(type, readFile(origin).program);
  const key = `${target}#${forwarded.method}`;
  if (names.length)
    fields.set(key, new Set([...(fields.get(key) ?? []), ...names]));
}

// Kept apart so `nativeOptions` stays short
function collectForwardedFields(
  files: string[],
  readFile: IReadFile,
): Map<string, Set<string>> {
  const fields = new Map<string, Set<string>>();
  for (const file of files.filter(name => name.endsWith('.android.js'))) {
    const ast = readFile(file);
    if (!ast.program.extra?.fromFlow) continue;
    traverse(ast, {
      ClassMethod(path) {
        recordForwardedField(file, path, readFile, fields);
      },
    });
  }
  return fields;
}

export function nativeOptions(files: string[], readFile: IReadFile) {
  const fields = collectForwardedFields(files, readFile);
  return (file: string, ast: File): void => {
    if (!fields.size) return;
    traverse(ast, {
      TSInterfaceDeclaration(path) {
        const { node } = path;
        if (
          !node.extends?.some(
            base =>
              t.isIdentifier(base.expression) &&
              isModuleBase(path, base.expression.name),
          )
        )
          return;
        for (const member of node.body.body) {
          if (!t.isTSPropertySignature(member) || !t.isIdentifier(member.key))
            continue;
          const names = fields.get(`${file}#${member.key.name}`);
          if (names) acceptNull(member, ast.program, names);
        }
      },
    });
  };
}
