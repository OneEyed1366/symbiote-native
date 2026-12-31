import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  File,
  FunctionDeclaration,
  ObjectExpression,
  Program,
  TSType,
  TSTypeElement,
} from '@babel/types';
import { ENGINE } from '../oracle/runtime-mock.ts';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
  traverse,
  type IReadFile,
} from '../source-graph.ts';
import { importedType, nonNullableField } from './codegen.ts';
import { aliasType } from './flow-native-options.ts';
import { destructuredInput } from './flow-rejections.ts';
import { localInit } from './native-handler-types.ts';
import { isNativeImport } from './native-value-imports.ts';

export function relativeImport(site: NodePath, file: string, name: string) {
  const binding = site.scope.getBinding(name)?.path;
  if (!binding?.isImportSpecifier() && !binding?.isImportDefaultSpecifier())
    return;
  if (!binding.parentPath.isImportDeclaration()) return;
  const { source } = binding.parentPath.node;
  if (!source.value.startsWith('.')) return;
  const target = resolveModule(file, source.value);
  if (target) return { target, binding };
}

function localImport(site: NodePath, file: string, name: string) {
  const imported = relativeImport(site, file, name);
  if (imported?.binding.isImportSpecifier())
    return `${imported.target}#${importedNameOf(imported.binding.node)}`;
}

function processedField(site: NodePath, object: ObjectExpression) {
  const [spread, field] = object.properties;
  if (
    object.properties.length !== 2 ||
    !t.isSpreadElement(spread) ||
    !t.isIdentifier(spread.argument)
  )
    return;
  if (
    !t.isObjectProperty(field, { computed: false }) ||
    !t.isIdentifier(field.key)
  )
    return;
  if (!t.isCallExpression(field.value)) return;
  const { callee, arguments: args } = field.value;
  if (
    !t.isIdentifier(callee) ||
    !isNativeImport(site.scope, callee.name, 'processColor')
  )
    return;
  const [source] = args;
  if (
    !t.isOptionalMemberExpression(source) ||
    !t.isNodesEquivalent(source.object, spread.argument)
  )
    return;
  if (!t.isNodesEquivalent(source.property, field.key)) return;
  const input = destructuredInput(site, spread.argument.name);
  if (input) return { ...input, color: field.key };
}

function groupType(site: NodePath<ObjectExpression>, file: string) {
  const fields: TSTypeElement[] = [];
  const imports = new Map<string, string>();
  for (const row of site.node.properties) {
    if (
      !t.isObjectProperty(row, { computed: false }) ||
      !t.isIdentifier(row.key) ||
      !t.isObjectExpression(row.value)
    )
      return;
    const input = processedField(site, row.value);
    if (
      !input ||
      !t.isTSTypeReference(input.type) ||
      !t.isIdentifier(input.type.typeName)
    )
      return;
    const name = input.type.typeName.name;
    const origin = localImport(site, file, name);
    if (!origin) return;
    imports.set(name, origin);
    const present = nonNullableField(input.type, input.key);
    const args = t.tsTypeParameterInstantiation([
      present,
      t.tsLiteralType(t.stringLiteral(input.color.name)),
    ]);
    const other = t.tsTypeReference(t.identifier('Omit'), args);
    const color = t.tsPropertySignature(
      t.cloneNode(input.color),
      t.tsTypeAnnotation(importedType(ENGINE, 'IProcessedColorValue')),
    );
    const type = t.tsIntersectionType([other, t.tsTypeLiteral([color])]);
    fields.push(
      t.tsPropertySignature(t.cloneNode(row.key), t.tsTypeAnnotation(type)),
    );
  }
  if (fields.length) return { imports, type: t.tsTypeLiteral(fields) };
}

function localType(program: Program, type?: TSType) {
  return t.isTSTypeReference(type) && t.isIdentifier(type.typeName)
    ? aliasType(program, type.typeName.name)
    : type;
}

function factoryFields(program: Program, type?: TSType) {
  const fn = localType(program, type);
  if (!t.isTSFunctionType(fn)) return [];
  const [input] = fn.parameters;
  if (!t.isIdentifier(input) || !t.isTSTypeAnnotation(input.typeAnnotation))
    return [];
  const props = localType(program, input.typeAnnotation.typeAnnotation);
  return t.isTSTypeLiteral(props) ? props.members : [];
}

function omittedArguments(
  call: NodePath<CallExpression>,
  payload: ObjectExpression,
) {
  const omitted = new Map<number, string>();
  const keys = new Set<string>();
  for (const prop of payload.properties) {
    if (
      !t.isObjectProperty(prop, { computed: false }) ||
      !t.isIdentifier(prop.key)
    )
      return omitted;
    keys.add(prop.key.name);
  }
  call.node.arguments.forEach((arg, index) => {
    if (!t.isIdentifier(arg)) return;
    const input = destructuredInput(call, arg.name);
    if (input && !keys.has(input.key)) omitted.set(index, input.key);
  });
  return omitted;
}

function capturedFields(
  fn: FunctionDeclaration,
  fields: TSTypeElement[],
  omitted: Map<number, string>,
) {
  for (const [index, name] of omitted) {
    const param = fn.params[index];
    if (
      !t.isIdentifier(param, { name }) ||
      !t.isTSTypeAnnotation(param.typeAnnotation)
    )
      continue;
    const type = param.typeAnnotation.typeAnnotation;
    if (!t.isTSIndexedAccessType(type) || !t.isTSLiteralType(type.indexType))
      continue;
    if (!t.isStringLiteral(type.indexType.literal, { value: name })) continue;
    const field = fields.find(
      item =>
        t.isTSPropertySignature(item) && t.isIdentifier(item.key, { name }),
    );
    if (!t.isTSPropertySignature(field) || !field.typeAnnotation) continue;
    if (t.isNodesEquivalent(field.typeAnnotation, param.typeAnnotation))
      field.optional = true;
  }
}

type IGroup = NonNullable<ReturnType<typeof groupType>> & {
  omitted: Map<number, string>;
};

export function colorInputs(
  files: string[],
  readFile: IReadFile,
  collect: (
    path: NodePath<import('@babel/types').JSXSpreadAttribute>,
    file: string,
  ) => void,
) {
  const groups = new Map<string, IGroup>();
  for (const file of files) {
    const ast = readFile(file);
    if (!ast.program.extra?.fromFlow) continue;
    traverse(ast, {
      JSXSpreadAttribute(path) {
        collect(path, file);
      },
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        if (!t.isIdentifier(callee) || !t.isObjectExpression(args[0])) return;
        const init = localInit(path, callee.name);
        if (!init?.isCallExpression() || !t.isIdentifier(init.node.callee))
          return;
        const factory = localImport(init, file, init.node.callee.name);
        if (!factory) return;
        const payload = args[0];
        const omitted = omittedArguments(init, payload);
        for (const prop of payload.properties) {
          if (
            !t.isObjectProperty(prop, { shorthand: true }) ||
            !t.isIdentifier(prop.key)
          )
            continue;
          const value = localInit(path, prop.key.name);
          if (!value?.isObjectExpression()) continue;
          const group = groupType(value, file);
          if (group)
            groups.set(`${factory}.${prop.key.name}`, { ...group, omitted });
        }
      },
    });
  }
  return (file: string, ast: File): void => {
    if (!groups.size) return;
    traverse(ast, {
      FunctionDeclaration(path) {
        const { id, returnType } = path.node;
        const parent = path.scope.parent;
        if (
          !id ||
          !t.isTSTypeAnnotation(returnType) ||
          !parent?.path.isProgram()
        )
          return;
        const fields = factoryFields(ast.program, returnType.typeAnnotation);
        for (const member of fields) {
          if (
            !t.isTSPropertySignature(member) ||
            !t.isIdentifier(member.key) ||
            !member.typeAnnotation
          )
            continue;
          const group = groups.get(`${file}#${id.name}.${member.key.name}`);
          if (
            !group ||
            !t.isTSTypeLiteral(member.typeAnnotation.typeAnnotation)
          )
            continue;
          if (
            ![...group.imports].every(
              ([name, origin]) => localImport(path, file, name) === origin,
            )
          )
            continue;
          capturedFields(path.node, fields, group.omitted);
          member.typeAnnotation.typeAnnotation = t.tsUnionType([
            member.typeAnnotation.typeAnnotation,
            t.cloneNode(group.type),
          ]);
        }
      },
    });
  };
}
