import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Program,
  Statement,
  TSType,
  TSTypeAnnotation,
  TSTypeReference,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  parseSource,
  resolveModule,
} from '../../source-graph.ts';
import {
  importOf,
  isNativeCodegenCall,
  nativeSpecOf,
} from '../native-views.ts';
import { isNativeImport } from '../native-value-imports.ts';
import { PORT_TARGET } from '../targets.ts';
import { IMPORT_BINDING, relativeSpecifier } from './sfc-imports.ts';
import type { IPackageState } from './sfc-imports.ts';
import { VUE_RUNTIME } from './runtime-names.ts';

const MAX_PROPS_HOPS = 4;

type IPropsLookup = { file: string; local: string; useFile: string };

function importedParamType(
  param: TSTypeReference,
  body: Statement[],
  lookup: IPropsLookup,
  state: IPackageState,
): TSType {
  const typeName = param.typeName;
  if (!t.isIdentifier(typeName)) return t.cloneNode(param);
  const imp = importOf(body, typeName.name);
  const spec = imp?.specifiers.find(each => each.local.name === typeName.name);
  const target =
    imp && spec ? resolveModule(lookup.file, imp.source.value) : null;
  if (!spec || !target) return t.cloneNode(param);
  const source = relativeSpecifier(
    state.outPathOf(lookup.useFile),
    state.outPathOf(target),
  ).replace(/\.tsx?$/, '');
  return t.tsImportType(
    t.stringLiteral(source),
    t.identifier(importedNameOf(spec)),
  );
}

function annotationProps(
  annotation: TSTypeAnnotation,
  body: Statement[],
  lookup: IPropsLookup,
  state: IPackageState,
): TSType | null {
  const node = annotation.typeAnnotation;
  const param = t.isTSTypeReference(node)
    ? node.typeParameters?.params[0]
    : undefined;
  if (!param) return null;
  return t.isTSTypeReference(param)
    ? importedParamType(param, body, lookup, state)
    : t.cloneNode(param);
}

function declaratorAnnotation(
  body: Statement[],
  local: string,
): TSTypeAnnotation | undefined {
  const declarators = body.flatMap(statement => {
    const decl = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    return t.isVariableDeclaration(decl) ? decl.declarations : [];
  });
  const hit = declarators.find(d => t.isIdentifier(d.id, { name: local }));
  return hit &&
    t.isIdentifier(hit.id) &&
    t.isTSTypeAnnotation(hit.id.typeAnnotation)
    ? hit.id.typeAnnotation
    : undefined;
}

function annotatedDeclaratorProps(
  lookup: IPropsLookup,
  state: IPackageState,
  hops = 0,
): TSType | null {
  if (hops > MAX_PROPS_HOPS) return null;
  const body = state.readFile(lookup.file).program.body;
  const imp = importOf(body, lookup.local);
  if (imp) {
    const spec = imp.specifiers.find(each => each.local.name === lookup.local);
    const target = spec ? resolveModule(lookup.file, imp.source.value) : null;
    return target && spec
      ? annotatedDeclaratorProps(
          { ...lookup, file: target, local: importedNameOf(spec) },
          state,
          hops + 1,
        )
      : null;
  }
  const annotation = declaratorAnnotation(body, lookup.local);
  return annotation ? annotationProps(annotation, body, lookup, state) : null;
}

function hostFactoryProps(
  value: NodePath<Expression>,
  file: string,
  state: IPackageState,
): TSType | null {
  if (!value.isIdentifier()) return null;
  const declared = annotatedDeclaratorProps(
    { file, local: value.node.name, useFile: file },
    state,
  );
  if (declared) return declared;
  const binding = value.scope.getBinding(value.node.name);
  if (binding?.constant && binding.path.isVariableDeclarator()) {
    const init = binding.path.node.init;
    if (init && isNativeCodegenCall(init))
      return init.typeParameters?.params[0] ?? null;
  }
  const spec = nativeSpecOf(file, value.node.name, state.readFile);
  if (!spec?.propsType) return null;
  const source = relativeSpecifier(
    state.outPathOf(file),
    state.outPathOf(spec.specFile),
  );
  return t.tsImportType(
    t.stringLiteral(source.replace(/\.ts$/, '')),
    t.identifier(spec.propsType),
  );
}

function takesComponent(path: NodePath<Expression>): boolean {
  if (!path.isMemberExpression() && !path.isOptionalMemberExpression())
    return false;
  if (path.node.computed) return false;
  const property = path.node.property;
  if (!t.isIdentifier(property)) return false;
  const owner = path.node.object;
  const binding = t.isIdentifier(owner)
    ? path.scope.getBinding(owner.name)
    : undefined;
  if (property.name === 'createAnimatedComponent') {
    return (
      !t.isIdentifier(owner) ||
      !isNativeImport(path.scope, owner.name, 'Animated')
    );
  }
  if (property.name !== 'create') return false;
  if (!binding?.path.isVariableDeclarator()) return false;
  let found = false;
  t.traverseFast(binding.path.node.id, node => {
    if (
      t.isTSTypeReference(node) &&
      t.isIdentifier(node.typeName, { name: 'ComponentType' })
    )
      found = true;
  });
  return found;
}

// Keep the component-type argument check apart from native host wrapping
function dropVueAnimatedType(path: NodePath): void {
  if (!t.isCallExpression(path.node) && !t.isOptionalCallExpression(path.node))
    return;
  const [value] = path.node.arguments;
  const [type] = path.node.typeParameters?.params ?? [];
  if (!t.isIdentifier(value) || !t.isTSTypeQuery(type)) return;
  if (!t.isIdentifier(type.exprName, { name: value.name })) return;
  const callee = path.node.callee;
  if (!t.isMemberExpression(callee, { computed: false })) return;
  if (!t.isIdentifier(callee.object)) return;
  if (!t.isIdentifier(callee.property, { name: 'createAnimatedComponent' }))
    return;
  if (!isNativeImport(path.scope, callee.object.name, 'Animated')) return;
  path.node.typeParameters = null;
}

function retargetVueComponentProps(program: NodePath<Program>): void {
  program.traverse({
    TSTypeReference(path) {
      const name = path.node.typeName;
      if (!t.isTSQualifiedName(name) || !t.isIdentifier(name.left)) return;
      if (!t.isIdentifier(name.right, { name: 'ComponentProps' })) return;
      const binding = path.scope.getBinding(name.left.name);
      const source = binding?.path.parentPath;
      if (
        !source?.isImportDeclaration() ||
        source.node.source.value !== 'react'
      )
        return;
      const [query] = path.node.typeParameters?.params ?? [];
      if (!t.isTSTypeQuery(query) || !t.isIdentifier(query.exprName)) return;
      const component = path.scope.getBinding(query.exprName.name);
      if (
        !component ||
        component.kind === IMPORT_BINDING ||
        component.path.isClassDeclaration()
      )
        return;
      const instance = t.tsTypeReference(
        t.identifier('InstanceType'),
        t.tsTypeParameterInstantiation([t.cloneNode(query)]),
      );
      path.replaceWith(
        t.tsIndexedAccessType(
          instance,
          t.tsLiteralType(t.stringLiteral('$props')),
        ),
      );
    },
  });
}

export function lowerNativeFactoryHosts(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  if (
    state.target !== PORT_TARGET.vueSfc &&
    state.target !== PORT_TARGET.vueTsx
  )
    return;
  if (state.target === PORT_TARGET.vueTsx) retargetVueComponentProps(program);
  const helper = program.scope.generateUidIdentifier('nativeFactoryHost');
  let used = false;
  program.traverse({
    'CallExpression|OptionalCallExpression'(path) {
      const callee = path.get('callee');
      dropVueAnimatedType(path);
      if (!callee.isExpression() || !takesComponent(callee)) return;
      const argument = path.get('arguments')[0];
      if (!argument?.isExpression()) return;
      const props = hostFactoryProps(argument, file, state);
      if (!props) return;
      const call = t.callExpression(t.cloneNode(helper), [
        t.cloneNode(argument.node),
      ]);
      call.typeParameters = t.tsTypeParameterInstantiation([props]);
      argument.replaceWith(call);
      used = true;
    },
  });
  if (!used) return;
  const render = program.scope.generateUidIdentifier('nativeFactoryH');
  const code = `function ${helper.name}<P extends object>(tag: unknown): import('${VUE_RUNTIME}').FunctionalComponent<P> {
    if (typeof tag !== 'string') throw new Error('native host did not register a tag');
    return (props, context) => ${render.name}(tag, props, context.slots.default?.());
  }`;
  const ast = parseSource(code, 'native-factory.ts');
  program.unshiftContainer('body', ast.program.body);
  program.unshiftContainer(
    'body',
    t.importDeclaration(
      [t.importSpecifier(render, t.identifier('h'))],
      t.stringLiteral(VUE_RUNTIME),
    ),
  );
}
