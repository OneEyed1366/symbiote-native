import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Function as IFunction,
  Program,
} from '@babel/types';
import { babelTypes as t, createFileReader } from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
const defaultReadFile: IReadFile = createFileReader();
import { KEEP_TYPE_ARGUMENT } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import {
  REACT_API,
  isComponentName,
  reactCallName,
  reactImportOf,
} from '../react-shapes.ts';
import { memoDerivedLocals } from './body-derived.ts';
import { lowerListPartition } from './list-partition.ts';
import { readProps } from './component-props.ts';
import type { IFileRun } from './statement-forms.ts';
import { CHILDREN_PROP } from './whole-props.ts';
import { resolveViewShotHost } from './view-shot.ts';
import { lowerScopedChildren } from './scoped-children.ts';
import { unwrapIdentityRefWrappers } from './hooks.ts';

// Helpers receive `children` as data even when the component renders a slot
const inputs = new WeakMap<Program, ReadonlySet<string>>();

function isVueAdapter(run: IFileRun) {
  return run.reactivity.hostAdapter === '@symbiote-native/vue';
}

export function isVueHelperInput(run: IFileRun, name: string) {
  if (!isVueAdapter(run)) return false;
  const { program } = run;
  const known = inputs.get(program.node);
  if (known) return known.has(name);
  const names = helperInputs(program);
  inputs.set(program.node, names);
  return names.has(name);
}

function helperInputs(program: NodePath<Program>) {
  const names = new Set<string>();
  for (const binding of Object.values(program.scope.bindings)) {
    const { path } = binding;
    if (
      !path.isFunctionDeclaration() ||
      isComponentName(binding.identifier.name)
    )
      continue;
    for (const param of path.node.params) {
      if (!t.isIdentifier(param) || !t.isTSTypeAnnotation(param.typeAnnotation))
        continue;
      const type = param.typeAnnotation.typeAnnotation;
      if (t.isTSTypeReference(type) && t.isIdentifier(type.typeName))
        names.add(type.typeName.name);
    }
  }
  return names;
}

function promiseMemo(call: CallExpression) {
  const [factory, deps] = call.arguments;
  if (!t.isArrayExpression(deps) || deps.elements.length) return null;
  if (!t.isArrowFunctionExpression(factory)) return null;
  if ([factory.params.length, factory.async].some(Boolean)) return null;
  const { body } = factory;
  if (
    !t.isNewExpression(body) ||
    !t.isIdentifier(body.callee, { name: 'Promise' })
  )
    return null;
  return body;
}

// Only `check(props)` gets the slot, `check(rest)` excludes it
function helperArguments(fn: NodePath<IFunction>) {
  const [param] = fn.node.params;
  if (!t.isIdentifier(param)) return [];
  const reads = fn.scope.getBinding(param.name)?.referencePaths ?? [];
  return reads.filter(
    path => path.parentPath?.isCallExpression() && path.listKey === 'arguments',
  );
}

// A getter leaves the slot untouched unless the helper reads `children`
function restoreHelperChildren(fn: NodePath<IFunction>, args: NodePath[]) {
  if (!args.length || !t.isObjectPattern(fn.node.params[0])) return;
  const { childrenName } = readProps(fn.node);
  if (!childrenName) return;
  for (const arg of args) {
    if (!arg.isObjectExpression()) continue;
    if (
      arg.scope.getBinding(childrenName) !== fn.scope.getBinding(childrenName)
    )
      refuse('shadowed children in helper argument');
    const body = t.blockStatement([
      t.returnStatement(t.identifier(childrenName)),
    ]);
    arg.node.properties.push(
      t.objectMethod('get', t.identifier(CHILDREN_PROP), [], body),
    );
  }
  fn.scope.crawl();
}

// A `Promise` executor can install a resolver needed before the first read of a lazy `computed`
export function prepareComponent(
  fn: NodePath<IFunction>,
  run: IFileRun,
  readFile?: IReadFile,
) {
  const fnBody = fn.get('body');
  if (fnBody.isBlockStatement())
    unwrapIdentityRefWrappers(fnBody, {
      react: run.react,
      vueApis: run.moduleApis,
      runtime: run.runtime,
      reactivity: run.reactivity,
    });
  const { react } = run;
  const isVue = isVueAdapter(run);
  const args = isVue ? helperArguments(fn) : [];
  if (isVue) lowerListPartition(fn, run.file, readFile ?? defaultReadFile);
  memoDerivedLocals(fn, react, run.hasJsxExpressions ?? run.print !== null);
  restoreHelperChildren(fn, args);
  if (isVue && t.isObjectPattern(fn.node.params[0])) {
    const { childrenName } = readProps(fn.node);
    if (childrenName)
      lowerScopedChildren(fn, childrenName, react, run.print !== null);
  }
  if (isVue) resolveViewShotHost(run.program);
  fn.traverse({
    TSAsExpression(path) {
      if (!isVue) return;
      const type = path.node.typeAnnotation;
      if (t.isTSTypeReference(type) && type.typeParameters)
        type.extra = { ...type.extra, [KEEP_TYPE_ARGUMENT]: true };
    },
    VariableDeclarator(path) {
      if (path.getFunctionParent() !== fn) return;
      const { init } = path.node;
      if (
        !t.isCallExpression(init) ||
        reactCallName(init, react) !== REACT_API.useMemo
      )
        return;
      const body = promiseMemo(init);
      if (body === null) return;
      const { callee } = init;
      if (t.isMemberExpression(callee) && callee.computed)
        refuse('computed React member for useMemo');
      const root = t.isMemberExpression(callee) ? callee.object : callee;
      if (!t.isIdentifier(root) || !reactImportOf(path, root.name, run.react))
        refuse('shadowed React useMemo');
      if (path.scope.getBinding('Promise'))
        refuse('shadowed Promise constructor');
      if (init.arguments.length !== 2) refuse('useMemo with extra arguments');
      body.extra = { ...body.extra, [KEEP_TYPE_ARGUMENT]: true };
      path.node.init = body;
    },
  });
}
