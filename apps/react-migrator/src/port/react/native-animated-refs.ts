import type { NodePath } from '@babel/traverse';
import type { Program, TSType, VariableDeclarator } from '@babel/types';
import {
  babelTypes as t,
  findImportTarget,
  importedNameOf,
  resolveModule,
} from '../../source-graph.ts';
import {
  lowerAnimatedNativeTags,
  wrappedView,
} from '../animated-native-tag.ts';
import {
  alignAngularNativeCommandRefs,
  readSiblingNativeBody,
} from '../angular/native-command-refs.ts';
import { lowerNativeTagValues } from '../native-tag-values.ts';
import { hostNodeType } from '../host-ref-types.ts';
import { exportedSpec, importOf, nativeSpecOf } from '../native-views.ts';
import {
  reactBindings,
  reactBindingsWithNamespace,
  reactCallName,
  reactTypeName,
} from '../react-shapes.ts';
import type { IPackageState } from '../vue-sfc/package-state.ts';

export function prepareNativeReferences(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  alignAngularNativeCommandRefs(
    program,
    file,
    state.readFile,
    state.adapterModule,
  );
  retypeNativeBindings(program, file, state);
  retypeAnimatedNativeRefs(program, file, state);
  lowerAnimatedNativeTags(program, file, state);
  lowerNativeTagValues(program, state);
}

function componentProps(decl: VariableDeclarator): TSType | null {
  const id = decl.id;
  let type =
    t.isIdentifier(id) && t.isTSTypeAnnotation(id.typeAnnotation)
      ? id.typeAnnotation.typeAnnotation
      : null;
  let value = decl.init;
  while (!type && t.isTSAsExpression(value)) {
    type = value.typeAnnotation;
    value = value.expression;
  }
  if (!t.isTSTypeReference(type) || !t.isTSQualifiedName(type.typeName))
    return null;
  if (!t.isIdentifier(type.typeName.left, { name: 'React' })) return null;
  if (!t.isIdentifier(type.typeName.right, { name: 'FC' })) return null;
  return type;
}

function hostRefProps(type: TSType, adapter: string): TSType {
  const omit = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([
      t.cloneNode(type),
      t.tsLiteralType(t.stringLiteral('ref')),
    ]),
  );
  const ref = t.tsImportType(
    t.stringLiteral('react'),
    t.identifier('RefAttributes'),
    t.tsTypeParameterInstantiation([hostNodeType(adapter)]),
  );
  return t.tsIntersectionType([omit, ref]);
}

function retypeNativeBindings(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  const native = readSiblingNativeBody(file, state.readFile)?.path ?? file;
  const declarations = program.get('body').flatMap(statement => {
    if (!statement.isExportNamedDeclaration()) return [];
    const decl = statement.get('declaration');
    return decl.isVariableDeclaration() ? decl.get('declarations') : [];
  });
  for (const item of declarations) {
    const { id } = item.node;
    if (!t.isIdentifier(id)) continue;
    if (!exportedSpec(native, id.name, state.readFile, 0)) continue;
    const type = componentProps(item.node);
    if (!t.isTSTypeReference(type) || !type.typeParameters) continue;
    const props = type.typeParameters.params[0];
    if (props)
      type.typeParameters.params[0] = hostRefProps(props, state.adapterModule);
  }
}

function importedTypeKey(
  program: Program,
  type: TSType,
  file: string,
): string | null {
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return null;
  const binding = findImportTarget(program.body, type.typeName.name);
  if (!binding) return null;
  const target = resolveModule(file, binding.module);
  return target ? `${target}:${binding.imported}` : null;
}

function propsOfNative(
  file: string,
  local: string,
  state: IPackageState,
): string | null {
  const body = state.readFile(file).program.body;
  const declaration = importOf(body, local);
  const specifier = declaration?.specifiers.find(
    each => each.local.name === local,
  );
  if (!declaration || !specifier) return null;
  const target = resolveModule(file, declaration.source.value);
  if (!target) return null;
  const name = importedNameOf(specifier);
  const nativeBody = state.readFile(target).program.body;
  for (const item of nativeBody) {
    if (
      !t.isExportNamedDeclaration(item) ||
      !t.isVariableDeclaration(item.declaration)
    )
      continue;
    const binding = item.declaration.declarations.find(each =>
      t.isIdentifier(each.id, { name }),
    );
    const type = binding && componentProps(binding);
    if (!t.isTSTypeReference(type)) continue;
    const props = type.typeParameters?.params[0];
    if (props)
      return importedTypeKey(state.readFile(target).program, props, target);
  }
  return null;
}

function refParameter(
  path: NodePath,
  react: ReturnType<typeof reactBindings>,
): NodePath | null {
  if (!path.isVariableDeclarator()) return null;
  const init = path.get('init');
  if (!init.isCallExpression() || reactCallName(init.node, react) !== 'useRef')
    return null;
  const params = init.get('typeParameters');
  if (!params.isTSTypeParameterInstantiation()) return null;
  const first = params.get('params')[0];
  if (
    !first?.isTSTypeReference() ||
    reactTypeName(first.node, react) !== 'Component'
  )
    return null;
  return first;
}

// Resolve the wrapped view separately so the ref rewrite only sees proven native views
function animatedPropsKey(
  path: NodePath<import('@babel/types').JSXOpeningElement>,
  file: string,
  state: IPackageState,
): string | null {
  if (!t.isJSXIdentifier(path.node.name)) return null;
  const name = path.node.name.name;
  const tag = path.scope.getBinding(name)?.path;
  if (!tag?.isVariableDeclarator()) {
    return nativeSpecOf(file, name, state.readFile)
      ? propsOfNative(file, name, state)
      : null;
  }
  const init = tag.get('init');
  if (!init.isExpression()) return null;
  const native = wrappedView(init);
  if (!native || !nativeSpecOf(file, native, state.readFile)) return null;
  return propsOfNative(file, native, state);
}

function retypeAnimatedNativeRefs(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  const react = reactBindingsWithNamespace(program);
  program.traverse({
    JSXOpeningElement(path) {
      const key = animatedPropsKey(path, file, state);
      if (!key) return;
      const attr = path.node.attributes.find(
        item =>
          t.isJSXAttribute(item) &&
          t.isJSXIdentifier(item.name, { name: 'ref' }),
      );
      if (!t.isJSXAttribute(attr) || !t.isJSXExpressionContainer(attr.value))
        return;
      if (!t.isIdentifier(attr.value.expression)) return;
      const binding = path.scope.getBinding(attr.value.expression.name);
      if (!binding) return;
      const type = refParameter(binding.path, react);
      if (!type?.isTSTypeReference()) return;
      const props = type.node.typeParameters?.params[0];
      if (!props || importedTypeKey(program.node, props, file) !== key) return;
      type.replaceWith(hostNodeType(state.adapterModule));
    },
  });
}
