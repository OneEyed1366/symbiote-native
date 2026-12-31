import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  File,
  JSXAttribute,
  Node,
  TSType,
} from '@babel/types';
import {
  babelTypes as t,
  parseFile,
  someNode,
  traverse,
} from '../../source-graph.ts';
import { isNativeImport } from '../native-value-imports.ts';
import { nativeSpecOf } from '../native-views.ts';
import { classLineage } from '../package-facts.ts';
import { thisMemberName } from '../react-shapes.ts';
import { hostNodeType } from '../react-types.ts';
import type { IPackageState } from '../vue-sfc/sfc-imports.ts';
import { preparePressHandlers } from './press-propagation.ts';
export { preparePressHandlers };

const METHODS = 'NativeMethods';
type IClass = NodePath<ClassDeclaration>;

function wrapsMethods(type: TSType, owner: IClass, name?: string): boolean {
  const inner = t.isTSParenthesizedType(type) ? type.typeAnnotation : type;
  if (!t.isTSIntersectionType(inner) || inner.types.length !== 2) return false;
  const [wrapper, methods] = inner.types;
  if (!t.isTSTypeReference(wrapper) || !t.isIdentifier(wrapper.typeName))
    return false;
  if (name && wrapper.typeName.name !== name) return false;
  return (
    t.isTSTypeReference(methods) &&
    t.isIdentifier(methods.typeName) &&
    isNativeImport(owner.scope, methods.typeName.name, METHODS)
  );
}

function refField(value: Node | undefined | null) {
  if (!t.isArrowFunctionExpression(value) || !t.isBlockStatement(value.body))
    return;
  const [statement] = value.body.body;
  if (value.body.body.length !== 1 || !t.isExpressionStatement(statement))
    return;
  const write = statement.expression;
  if (!t.isAssignmentExpression(write, { operator: '=' })) return;
  const [param] = value.params;
  if (
    !t.isIdentifier(param) ||
    !t.isIdentifier(write.right, { name: param.name })
  )
    return;
  return thisMemberName(write.left);
}

function instanceField(owner: ClassDeclaration, name: string) {
  const member = owner.body.body.find(
    each => t.isClassProperty(each) && t.isIdentifier(each.key, { name }),
  );
  if (t.isClassProperty(member) && !member.static && !member.computed)
    return member;
}

function widenStoredRef(
  owner: IClass,
  setter: string,
  adapter: string,
): boolean {
  const target = instanceField(owner.node, setter);
  if (!target) return false;
  const field = refField(target.value);
  if (!field) return false;
  const storage = instanceField(owner.node, field);
  if (!storage) return false;
  const members = owner.node.body.body;
  const annotations = [storage.typeAnnotation, ...setterParameters(target)];
  if (annotations.length < 2) return false;
  for (const member of members) {
    if (
      t.isClassMethod(member) &&
      returnsField(member, field) &&
      member.returnType
    )
      annotations.push(member.returnType);
  }
  const unions = annotations.map(annotation => {
    if (
      !t.isTSTypeAnnotation(annotation) ||
      !t.isTSUnionType(annotation.typeAnnotation)
    )
      return;
    const union = annotation.typeAnnotation;
    if (!union.types.some(type => t.isTSNullKeyword(type))) return;
    if (
      union.types.some(type => wrapsMethods(type, owner, owner.node.id?.name))
    )
      return union;
  });
  if (!unions.every(union => union !== undefined)) return false;
  const host = hostNodeType(adapter);
  for (const union of unions) {
    if (!union.types.some(type => t.isNodesEquivalent(type, host)))
      union.types.push(t.cloneNode(host));
  }
  return true;
}

function setterParameters(target: import('@babel/types').ClassProperty) {
  const signature = target.typeAnnotation;
  const args = [];
  if (
    t.isTSTypeAnnotation(signature) &&
    t.isTSFunctionType(signature.typeAnnotation)
  ) {
    args.push(signature.typeAnnotation.parameters[0]);
  }
  if (t.isArrowFunctionExpression(target.value))
    args.push(target.value.params[0]);
  return args.flatMap(arg =>
    t.isIdentifier(arg) && arg.typeAnnotation ? [arg.typeAnnotation] : [],
  );
}

function returnsField(member: Node, field: string): boolean {
  if (
    !t.isClassMethod(member) ||
    member.static ||
    member.body.body.length !== 1
  )
    return false;
  const [statement] = member.body.body;
  return (
    t.isReturnStatement(statement) &&
    thisMemberName(statement.argument) === field
  );
}

function forwardedRef({ name, value }: JSXAttribute) {
  if (
    !t.isJSXIdentifier(name, { name: 'ref' }) ||
    !t.isJSXExpressionContainer(value)
  )
    return;
  const callback = value.expression;
  if (
    !t.isArrowFunctionExpression(callback) ||
    !t.isCallExpression(callback.body)
  )
    return;
  const setter = thisMemberName(callback.body.callee);
  const [arg] = callback.body.arguments;
  const [param] = callback.params;
  if (!setter || !t.isTSAsExpression(arg) || !t.isIdentifier(param)) return;
  if (!t.isIdentifier(arg.expression, { name: param.name })) return;
  return { setter, arg, call: callback.body };
}

function setterOwner(
  keys: string[],
  classes: Map<string, IClass>,
  setter: string,
) {
  for (const key of keys) {
    const base = classes.get(key);
    if (!base) return;
    const members = base.node.body.body;
    if (
      members.some(
        each => 'key' in each && t.isIdentifier(each.key, { name: setter }),
      )
    )
      return base;
  }
}

function projectCallback(
  path: NodePath<JSXAttribute>,
  file: string,
  classes: Map<string, IClass>,
  state: IPackageState,
) {
  const ref = forwardedRef(path.node);
  const opening = path.parentPath.node;
  if (
    !ref ||
    !t.isJSXOpeningElement(opening) ||
    !t.isJSXIdentifier(opening.name)
  )
    return;
  const tag = opening.name.name;
  const binding = path.scope.getBinding(tag);
  if (
    !binding?.scope.path.isProgram() ||
    !nativeSpecOf(file, tag, state.readFile)
  )
    return;
  const owner = path.findParent(parent => parent.isClassDeclaration());
  if (
    !owner?.isClassDeclaration() ||
    !owner.node.id ||
    !wrapsMethods(ref.arg.typeAnnotation, owner)
  )
    return;
  const base = setterOwner(
    classLineage(file, owner.node.id.name),
    classes,
    ref.setter,
  );
  if (base && widenStoredRef(base, ref.setter, state.adapterModule))
    ref.call.arguments[0] = ref.arg.expression;
}

// Базовый класс может встретиться раньше файла, где его метод получает нативную ссылку
export function prepareClassRefs(files: string[], state: IPackageState) {
  const parsed = new Map<string, File>();
  const classes = new Map<string, IClass>();
  for (const file of files) {
    const source = state.readFile(file);
    if (!someNode(source, node => t.isIdentifier(node, { name: METHODS })))
      continue;
    const ast = parseFile(file);
    parsed.set(file, ast);
    traverse(ast, {
      ClassDeclaration(path) {
        const enclosing = path.parentPath.scope;
        if (!path.node.id || !enclosing.path.isProgram()) return;
        const [key] = classLineage(file, path.node.id.name);
        if (key) classes.set(key, path);
      },
    });
  }
  for (const [file, ast] of parsed) {
    traverse(ast, {
      JSXAttribute(path) {
        projectCallback(path, file, classes, state);
      },
    });
  }
  preparePressHandlers(files, state, parsed);
  return parsed;
}
