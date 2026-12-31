// Matches single-child ref relay components (e.g. Wrap) so they lower to kept classes
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Function as IFunction,
  ObjectPattern,
  ObjectProperty,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  REACT_API,
  containsJsx,
  isHeadless,
  isHookName,
  reactCallName,
  reactImportOf,
} from '../react-shapes.ts';
import { PORT_RUNTIME } from './runtime-names.ts';
import type { IFileRun } from './statement-forms.ts';
import { REF_PROP } from './template-attributes.ts';
import { CHILDREN_PROP } from './whole-props.ts';

const ONLY_METHOD = 'only';

export type IWrapMatch = {
  name: string;
  fn: NodePath<IFunction>;
  params: ObjectPattern;
  childName: string;
};

export type IWrapCandidate = { name: string; fn: NodePath<IFunction> };

export function propKeyName(prop: ObjectProperty): string | null {
  if (prop.computed) return null;
  if (t.isIdentifier(prop.key)) return prop.key.name;
  if (t.isStringLiteral(prop.key)) return prop.key.value;
  return null;
}

function isChildrenOnlyCall(
  node: Expression | null | undefined,
  run: IFileRun,
  scope: NodePath,
): boolean {
  if (!t.isCallExpression(node) || node.arguments.length !== 1) return false;
  const { callee } = node;
  if (!t.isMemberExpression(callee) || callee.computed) return false;
  if (!t.isIdentifier(callee.property, { name: ONLY_METHOD })) return false;
  const { object } = callee;
  if (t.isIdentifier(object)) {
    return (
      reactImportOf(scope, object.name, run.react) === PORT_RUNTIME.children
    );
  }
  if (!t.isMemberExpression(object) || object.computed) return false;
  if (!t.isIdentifier(object.object)) return false;
  return (
    t.isIdentifier(object.property, { name: PORT_RUNTIME.children }) &&
    reactImportOf(scope, object.object.name, run.react) === '*'
  );
}

export function isCloneElementCall(
  node: CallExpression,
  run: IFileRun,
  scope: NodePath,
): boolean {
  if (node.arguments.length < 2) return false;
  const { callee } = node;
  if (t.isIdentifier(callee)) {
    return (
      reactImportOf(scope, callee.name, run.react) === PORT_RUNTIME.cloneElement
    );
  }
  if (!t.isMemberExpression(callee) || callee.computed) return false;
  if (!t.isIdentifier(callee.object)) return false;
  return (
    t.isIdentifier(callee.property, { name: PORT_RUNTIME.cloneElement }) &&
    reactImportOf(scope, callee.object.name, run.react) === '*'
  );
}

function hasObjectProp(pattern: ObjectPattern, name: string): boolean {
  return pattern.properties.some(
    prop =>
      t.isObjectProperty(prop) &&
      !prop.computed &&
      t.isIdentifier(prop.key, { name }),
  );
}

function isRefCallbackClone(
  call: CallExpression,
  callbackLocals: ReadonlySet<string>,
): boolean {
  const [, extra] = call.arguments;
  if (!t.isObjectExpression(extra)) return false;
  const refProp = extra.properties.find(
    (prop): prop is ObjectProperty =>
      t.isObjectProperty(prop) && propKeyName(prop) === REF_PROP,
  );
  return (
    refProp !== undefined &&
    t.isIdentifier(refProp.value) &&
    callbackLocals.has(refProp.value.name)
  );
}

function assignedChildName(path: NodePath<CallExpression>): string | null {
  const parent = path.parentPath;
  if (parent.isVariableDeclarator() && t.isIdentifier(parent.node.id)) {
    return parent.node.id.name;
  }
  if (
    parent.isAssignmentExpression({ operator: '=' }) &&
    t.isIdentifier(parent.node.left)
  ) {
    return parent.node.left.name;
  }
  return null;
}

function scanWrapBody(fn: NodePath<IFunction>, run: IFileRun) {
  const state: {
    callbackLocals: Set<string>;
    onlyUseCallback: boolean;
    childName: string | null;
    hasRefClone: boolean;
  } = {
    callbackLocals: new Set(),
    onlyUseCallback: true,
    childName: null,
    hasRefClone: false,
  };

  fn.traverse({
    CallExpression(path) {
      const hook = reactCallName(path.node, run.react);
      if (hook !== null && isHookName(hook)) {
        if (hook !== REACT_API.useCallback) {
          state.onlyUseCallback = false;
          path.stop();
          return;
        }
        const parent = path.parentPath;
        if (parent.isVariableDeclarator() && t.isIdentifier(parent.node.id)) {
          state.callbackLocals.add(parent.node.id.name);
        }
      }
      if (isChildrenOnlyCall(path.node, run, path)) {
        state.childName = assignedChildName(path) ?? state.childName;
      }
      if (
        isCloneElementCall(path.node, run, path) &&
        isRefCallbackClone(path.node, state.callbackLocals)
      ) {
        state.hasRefClone = true;
      }
    },
  });

  if (!state.onlyUseCallback || !state.childName || !state.hasRefClone) {
    return null;
  }
  return state.childName;
}

export function matchWrapFunction(
  candidate: IWrapCandidate | null,
  run: IFileRun,
): IWrapMatch | null {
  if (!candidate) {
    return null;
  }
  const { name, fn } = candidate;
  if (containsJsx(fn.node) || isHeadless(fn.node)) return null;
  const [firstParam] = fn.node.params;
  if (!t.isObjectPattern(firstParam)) return null;
  if (
    !hasObjectProp(firstParam, CHILDREN_PROP) ||
    !hasObjectProp(firstParam, REF_PROP)
  ) {
    return null;
  }
  if (!t.isBlockStatement(fn.node.body)) return null;
  const childName = scanWrapBody(fn, run);
  return childName ? { name, fn, params: firstParam, childName } : null;
}

export function propsTypeFromParam(
  param: ObjectPattern,
  declaration: NodePath<Statement>,
): TSType | null {
  if (t.isTSTypeAnnotation(param.typeAnnotation)) {
    return t.cloneNode(param.typeAnnotation.typeAnnotation);
  }
  if (!declaration.isVariableDeclaration()) return null;
  const [declarator] = declaration.node.declarations;
  if (!t.isIdentifier(declarator?.id)) return null;
  const idType = declarator.id.typeAnnotation;
  if (!t.isTSTypeAnnotation(idType)) return null;
  if (!t.isTSTypeReference(idType.typeAnnotation)) return null;
  const firstArg = idType.typeAnnotation.typeParameters?.params[0];
  return firstArg ? t.cloneNode(firstArg) : null;
}
