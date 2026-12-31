// Kept apart from matching so each file stays readable: matching lives beside this emitter
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  ClassBody,
  Declaration,
  Expression,
  ObjectExpression,
  Statement,
  TSType,
} from '@babel/types';
import {
  babelTypes as t,
  createFileReader,
  parseSource,
} from '../../source-graph.ts';
import { optionalPropType } from '../codegen.ts';
import { REACT_API, reactBindings, reactCallName } from '../react-shapes.ts';
import { lowerChildReads, retypeElements } from '../react-types.ts';
import { PORT_RUNTIME } from './runtime-names.ts';
import type { IFileRun } from './statement-forms.ts';
import { CHILDREN_PROP } from './whole-props.ts';
import {
  isCloneElementCall,
  matchWrapFunction,
  propKeyName,
  propsTypeFromParam,
} from './wrap-component-match.ts';
import type { IWrapCandidate, IWrapMatch } from './wrap-component-match.ts';

const EVENT_PROP = /^on[A-Z]/;
const USE_CALLBACK_METHOD = '_useCallback';
const FORWARDS_REF_PROP = 'forwardsRefProp';

const MEMO_HELPER_SOURCE = `class Helper {
  private _memo: Array<{ fn: unknown; deps: unknown[] } | undefined> = [];
  private _useCallback<T>(slot: number, fn: T, deps: unknown[]): T {
    const prev = this._memo[slot];
    if (
      prev &&
      prev.deps.length === deps.length &&
      deps.every((dep, index) => Object.is(dep, prev.deps[index]))
    ) {
      return prev.fn as T;
    }
    this._memo[slot] = { fn, deps };
    return fn;
  }
}`;

function typeHasMember(type: TSType, name: string): boolean {
  if (t.isTSTypeLiteral(type)) {
    return type.members.some(
      member =>
        t.isTSPropertySignature(member) &&
        !member.computed &&
        t.isIdentifier(member.key, { name }),
    );
  }
  if (t.isTSIntersectionType(type)) {
    return type.types.some(part => typeHasMember(part, name));
  }
  return false;
}

function buildMemoHelper(): ClassBody['body'] {
  const file = parseSource(MEMO_HELPER_SOURCE, 'wrap-memo.ts');
  const first = file.program.body[0];
  if (!t.isClassDeclaration(first)) return [];
  return first.body.body.map(member => t.cloneNode(member, true));
}

function splitVueEventProps(extra: ObjectExpression): {
  base: ObjectExpression;
  events: Array<{ key: string; value: Expression }>;
} {
  const baseProps: ObjectExpression['properties'] = [];
  const events: Array<{ key: string; value: Expression }> = [];
  for (const prop of extra.properties) {
    if (t.isObjectProperty(prop) && t.isExpression(prop.value)) {
      const key = propKeyName(prop);
      if (key && EVENT_PROP.test(key)) {
        events.push({ key, value: prop.value });
        continue;
      }
    }
    baseProps.push(prop);
  }
  return { base: t.objectExpression(baseProps), events };
}

function rewriteVueCloneReturn(
  path: NodePath<CallExpression>,
  body: NodePath,
  run: IFileRun,
): void {
  const [childArg, extraArg] = path.node.arguments;
  if (run.portKept !== undefined || run.reactivity.hasChildRegistry) return;
  if (!t.isExpression(childArg) || !t.isObjectExpression(extraArg)) return;
  const { base, events } = splitVueEventProps(extraArg);
  const parent = path.parentPath;
  if (events.length === 0 || !parent.isReturnStatement()) return;

  const clonedId = body.scope.generateUidIdentifier('cloned');
  const cloneCall = t.callExpression(t.identifier(PORT_RUNTIME.cloneElement), [
    childArg,
    base,
  ]);
  const assignments = events.map(({ key, value }) =>
    t.expressionStatement(
      t.assignmentExpression(
        '=',
        t.memberExpression(
          t.memberExpression(clonedId, t.identifier('props')),
          t.identifier(key),
        ),
        value,
      ),
    ),
  );
  parent.replaceWithMultiple([
    t.variableDeclaration('const', [t.variableDeclarator(clonedId, cloneCall)]),
    ...assignments,
    t.returnStatement(t.cloneNode(clonedId)),
  ]);
  run.runtime.add(PORT_RUNTIME.cloneElement);
  path.skip();
}

function rewriteWrapBody(body: NodePath, run: IFileRun): void {
  let slot = 0;
  body.traverse({
    CallExpression(path) {
      if (reactCallName(path.node, run.react) === REACT_API.useCallback) {
        const [callback, deps] = path.node.arguments;
        if (!t.isExpression(callback) || !t.isExpression(deps)) return;
        path.replaceWith(
          t.callExpression(
            t.memberExpression(
              t.thisExpression(),
              t.identifier(USE_CALLBACK_METHOD),
            ),
            [t.numericLiteral(slot++), callback, deps],
          ),
        );
        return;
      }
      if (isCloneElementCall(path.node, run, path)) {
        if (path.node.arguments.length > 2) {
          path.node.arguments = path.node.arguments.slice(0, 2);
        }
        rewriteVueCloneReturn(path, body, run);
      }
    },
  });
}

function withChildrenProp(propsType: TSType): TSType {
  if (typeHasMember(propsType, CHILDREN_PROP)) return propsType;
  return t.tsIntersectionType([
    propsType,
    optionalPropType(CHILDREN_PROP, t.tsUnknownKeyword()),
  ]);
}

function buildWrapClass(match: IWrapMatch, propsType: TSType | null) {
  const { name, fn, params } = match;
  const body = fn.node.body;
  if (!t.isBlockStatement(body)) return null;

  const destructure = t.cloneNode(params);
  destructure.typeAnnotation = null;
  const renderMethod = t.classMethod(
    'method',
    t.identifier('render'),
    [],
    t.blockStatement([
      t.variableDeclaration('const', [
        t.variableDeclarator(
          destructure,
          t.memberExpression(t.thisExpression(), t.identifier('props')),
        ),
      ]),
      ...body.body.map(node => t.cloneNode(node, true)),
    ]),
  );
  const forwardsRefProp = Object.assign(
    t.classProperty(t.identifier(FORWARDS_REF_PROP), t.booleanLiteral(true)),
    { static: true },
  );
  const keptName = `${name}Kept`;
  const keptClass = t.classDeclaration(
    t.identifier(keptName),
    t.identifier(PORT_RUNTIME.portedComponent),
    t.classBody([forwardsRefProp, ...buildMemoHelper(), renderMethod]),
  );
  if (propsType) {
    keptClass.superTypeParameters = t.tsTypeParameterInstantiation([
      withChildrenProp(propsType),
    ]);
  }
  return { keptName, keptClass };
}

function finishWrapRuntime(classPath: NodePath, run: IFileRun): void {
  rewriteWrapBody(classPath, run);
  lowerChildReads(classPath, run);
  retypeElements(classPath, reactBindings(run.program, true), {
    ...run.reactivity,
    isChildrenTyped: true,
  });
  run.runtime.add(PORT_RUNTIME.portedComponent);
  run.runtime.add(
    run.portKept === undefined
      ? PORT_RUNTIME.keptElement
      : PORT_RUNTIME.keptComponent,
  );
  run.runtime.add(PORT_RUNTIME.children);
  run.runtime.add(PORT_RUNTIME.cloneElement);
}

function buildExportedWrap(
  name: string,
  keptName: string,
  propsType: TSType | null,
  run: IFileRun,
): Declaration {
  if (run.portKept === undefined) {
    return t.variableDeclaration('const', [
      t.variableDeclarator(
        t.identifier(name),
        t.callExpression(t.identifier(PORT_RUNTIME.keptElement), [
          t.identifier(keptName),
        ]),
      ),
    ]);
  }
  return run.portKept({
    name,
    element: keptName,
    propsType: propsType ? withChildrenProp(propsType) : undefined,
    base: undefined,
    open: [],
    file: run.file,
    readFile: createFileReader(),
    program: run.program,
  });
}

export function portWrapComponent(
  statement: NodePath<Statement>,
  declaration: NodePath<Statement>,
  candidate: IWrapCandidate | null,
  run: IFileRun,
): boolean {
  const match = matchWrapFunction(candidate, run);
  if (!match) return false;

  const propsType = propsTypeFromParam(match.params, declaration);
  const built = buildWrapClass(match, propsType);
  if (!built) return false;

  const { name } = match;
  const isDefault = statement.isExportDefaultDeclaration();
  const isNamed = statement.isExportNamedDeclaration();
  const [classPath] = statement.replaceWithMultiple([built.keptClass]);
  if (!classPath) return false;
  const exported = buildExportedWrap(name, built.keptName, propsType, run);
  if (isDefault) {
    classPath.insertAfter([
      exported,
      t.exportDefaultDeclaration(t.identifier(name)),
    ]);
  } else if (isNamed) {
    classPath.insertAfter(t.exportNamedDeclaration(exported));
  } else {
    classPath.insertAfter(exported);
  }
  finishWrapRuntime(classPath, run);
  return true;
}
