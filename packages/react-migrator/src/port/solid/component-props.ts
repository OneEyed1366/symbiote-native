import type { NodePath } from '@babel/traverse';
import type {
  Program,
  TSPropertySignature,
  TSType,
  TSTypeQuery,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  findImportTarget,
  resolveModule,
  someNode,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { importedType } from '../codegen.ts';
import { wrappedView } from '../animated-native-tag.ts';
import { drawnName } from '../react-type-names.ts';
import { isFunctionValue } from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { hostNodeType } from '../host-ref-types.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';
import { REF_PROP } from '../vue-sfc/component-props.ts';

const HOST_MODULE = '@symbiote-native/solid';

function isDrawnFactory(
  site: NodePath,
  name: string,
  file: string,
  readFile: IReadFile,
): boolean {
  const program = site.scope.getProgramParent().path.node;
  if (!t.isProgram(program)) return false;
  const target = findImportTarget(program.body, name);
  if (!target?.module.startsWith('.')) return false;
  const path = resolveModule(file, target.module);
  if (!path) return false;
  const source = readFile(path).program;
  return source.body.some(statement => {
    const declaration =
      t.isExportDefaultDeclaration(statement) ||
      t.isExportNamedDeclaration(statement)
        ? statement.declaration
        : null;
    if (!t.isFunctionDeclaration(declaration) || declaration.declare)
      return false;
    if (
      target.imported !== DEFAULT_EXPORT &&
      declaration.id?.name !== target.imported
    )
      return false;
    return someNode(
      declaration.body,
      node => t.isJSXElement(node) || t.isJSXFragment(node),
    );
  });
}

function isLocalComponent(
  query: TSTypeQuery,
  site: NodePath,
  file: string,
  readFile: IReadFile,
): boolean {
  if (!t.isIdentifier(query.exprName)) return false;
  const binding = site.scope.getBinding(query.exprName.name);
  if (!binding || !binding.constant) return false;
  if (binding.path.isFunctionDeclaration()) return true;
  if (!binding.path.isVariableDeclarator()) return false;
  const init = binding.path.node.init;
  if (isFunctionValue(init)) return true;
  if (!t.isCallExpression(init) || !t.isIdentifier(init.callee)) return false;
  return isDrawnFactory(site, init.callee.name, file, readFile);
}

function solidPropsOf(query: TSTypeQuery) {
  return importedType('solid-js', 'ComponentProps', t.cloneNode(query));
}

function reactRefArgument(
  type: TSType | undefined,
  react: IReactBindings,
  site: NodePath,
): TSType | null {
  if (!type || !t.isTSTypeReference(type)) return null;
  if (type.typeParameters?.params.length !== 1) return null;
  if (drawnName(type, react, site) !== 'Ref') return null;
  return type.typeParameters.params[0];
}

function solidRefOf(argument: TSType, site: NodePath): TSType {
  return importedType('solid-js', 'Ref', solidRefTarget(argument, site));
}

function solidRefTarget(argument: TSType, site: NodePath): TSType {
  if (t.isTSTypeReference(argument) && t.isIdentifier(argument.typeName)) {
    const binding = site.scope.getBinding(argument.typeName.name);
    const declaration = binding?.path.parentPath?.node;
    if (
      t.isImportDeclaration(declaration) &&
      declaration.source.value === REACT_NATIVE_MODULE
    ) {
      return hostNodeType(HOST_MODULE);
    }
  }
  return t.tsTypeReference(
    t.identifier('NonNullable'),
    t.tsTypeParameterInstantiation([t.cloneNode(argument)]),
  );
}

// `ref` on props takes Solid's ref; `RefObject` and function args keep React's type
function solidRefMember(
  node: TSPropertySignature,
  react: IReactBindings,
  site: NodePath,
): TSType | null {
  if (node.computed || !t.isIdentifier(node.key, { name: 'ref' })) return null;
  const type = node.typeAnnotation?.typeAnnotation;
  if (!t.isTSUnionType(type)) {
    const argument = reactRefArgument(type, react, site);
    return argument ? solidRefOf(argument, site) : null;
  }
  const params = type.types.map(each => {
    const argument = reactRefArgument(each, react, site);
    return argument ? solidRefOf(argument, site) : each;
  });
  return t.tsUnionType(params);
}

const REF_OBJECT = 'RefObject';

function isRefLiteral(type: TSType): boolean {
  return (
    t.isTSLiteralType(type) &&
    t.isStringLiteral(type.literal, { value: REF_PROP })
  );
}

function hasRefObjectMember(
  declaration: import('@babel/types').TSInterfaceDeclaration,
  react: IReactBindings,
  site: NodePath,
): boolean {
  return declaration.body.body.some(member => {
    if (
      !t.isTSPropertySignature(member) ||
      member.computed ||
      !t.isIdentifier(member.key, { name: REF_PROP })
    ) {
      return false;
    }
    const type = member.typeAnnotation?.typeAnnotation;
    return (
      type !== undefined &&
      t.isTSTypeReference(type) &&
      drawnName(type, react, site) === REF_OBJECT
    );
  });
}

// Solid converts `Ref<T>` on base interfaces, so `ref?: RefObject<...>` needs `'ref'` omitted
function omitRefFromExtendedBases(
  declaration: import('@babel/types').TSInterfaceDeclaration,
): void {
  if (!declaration.extends?.length) return;
  const refKey = t.tsLiteralType(t.stringLiteral(REF_PROP));
  for (const base of declaration.extends) {
    if (
      !t.isIdentifier(base.expression, { name: 'Omit' }) ||
      base.typeParameters?.params.length !== 2
    ) {
      continue;
    }
    const [, keys] = base.typeParameters.params;
    if (isRefLiteral(keys)) continue;
    if (t.isTSUnionType(keys) && keys.types.some(isRefLiteral)) continue;
    base.typeParameters.params[1] = t.isTSUnionType(keys)
      ? t.tsUnionType([...keys.types, refKey])
      : t.tsUnionType([keys, refKey]);
  }
}

export function retargetSolidComponentProps(
  program: NodePath<Program>,
  react: IReactBindings,
  file: string,
  readFile: IReadFile,
): void {
  program.scope.crawl();
  program.traverse({
    TSInterfaceDeclaration(path) {
      if (hasRefObjectMember(path.node, react, path))
        omitRefFromExtendedBases(path.node);
    },
    TSTypeReference(path) {
      if (drawnName(path.node, react, path) !== 'ComponentProps') return;
      const [query] = path.node.typeParameters?.params ?? [];
      if (
        t.isTSTypeQuery(query) &&
        isLocalComponent(query, path, file, readFile)
      )
        path.replaceWith(solidPropsOf(query));
    },
    CallExpression(path) {
      const callee = path.get('callee');
      if (!callee.isMemberExpression()) return;
      if (!callee.get('object').referencesImport('react-native', 'Animated'))
        return;
      const wrapped = wrappedView(path);
      const [query] = path.node.typeParameters?.params ?? [];
      if (!wrapped || !t.isTSTypeQuery(query)) return;
      if (!t.isIdentifier(query.exprName, { name: wrapped })) return;
      if (!isLocalComponent(query, path, file, readFile)) return;
      path.node.typeParameters = t.tsTypeParameterInstantiation([
        solidPropsOf(query),
      ]);
    },
    TSPropertySignature(path) {
      const parent = path.parentPath;
      const isPropsContract =
        parent.isTSInterfaceBody() ||
        (parent.isTSTypeLiteral() &&
          parent.parentPath.isTSTypeAliasDeclaration());
      if (!isPropsContract) return;
      const next = solidRefMember(path.node, react, path);
      if (!next || !path.node.typeAnnotation) return;
      path.node.typeAnnotation = t.tsTypeAnnotation(next);
    },
  });
}
