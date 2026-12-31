import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Expression,
  FunctionDeclaration,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { classAsFunction, extendsReactComponent } from './class-components.ts';
import { lifecycleOf, RENDER } from './class-members.ts';
import { inlineClassMixin } from './class-mixin.ts';
import { drawnCall, lowerElements } from './kept-elements.ts';
import type { IKeptRun } from './kept-elements.ts';
import { refuse } from './ledger.ts';
import { reactCallName, reactImportOf } from './react-shapes.ts';
import { lowerChildReads } from './react-types.ts';
import { readsOnlyChild } from './kept-only-child.ts';
import { PORT_TARGET } from './targets.ts';
import { readContext } from './vue-sfc/hook-rules.ts';
import { PORT_RUNTIME } from './vue-sfc/runtime-names.ts';
import type { IFileRun } from './vue-sfc/statement-forms.ts';

type ISource = Pick<IKeptRun, 'file' | 'tagOf' | 'readFile'>;

function targetOf(run: IFileRun) {
  if (run.portKept) return PORT_TARGET.angular;
  if (run.hasRunes) return PORT_TARGET.svelte;
  if (run.reactivity.hasChildRegistry) return PORT_TARGET.solid;
  return run.print ? PORT_TARGET.vueTsx : PORT_TARGET.vueSfc;
}

export function lowerClassRefs(
  local: NodePath<ClassDeclaration>,
  run: Pick<IKeptRun, 'react'>,
) {
  local.traverse({
    CallExpression(path) {
      if (reactCallName(path.node, run.react) !== 'createRef') return;
      const { callee } = path.node;
      const owner = t.isMemberExpression(callee) ? callee.object : callee;
      if (!t.isIdentifier(owner) || !reactImportOf(path, owner.name, run.react))
        return;
      const box = t.objectExpression([
        t.objectProperty(t.identifier('current'), t.nullLiteral()),
      ]);
      const type = path.node.typeParameters?.params[0];
      path.replaceWith(
        t.isTSType(type)
          ? t.tsAsExpression(
              box,
              t.tsTypeLiteral([
                t.tsPropertySignature(
                  t.identifier('current'),
                  t.tsTypeAnnotation(t.tsUnionType([type, t.tsNullKeyword()])),
                ),
              ]),
            )
          : box,
      );
    },
  });
}
function lowerClass(
  local: NodePath<ClassDeclaration>,
  run: IFileRun,
  source: ISource,
) {
  lowerClassRefs(local, run);
  const [untold] = lifecycleOf(local.node).untold;
  if (untold) refuse(`class component member ${untold} has no rule`);
  local.node.superClass = t.identifier(PORT_RUNTIME.portedComponent);
  run.runtime.add(PORT_RUNTIME.portedComponent);
  for (const member of local.get('body').get('body')) {
    if (
      member.isClassMethod() &&
      t.isIdentifier(member.node.key, { name: RENDER })
    ) {
      member.node.override = false;
      member.node.returnType = null;
    }
    if (!member.isClassProperty() || !member.node.static) continue;
    if (!t.isIdentifier(member.node.key, { name: 'contextType' })) continue;
    const context = readContext(member.node.value ?? undefined);
    const holder = local.scope.generateUidIdentifier('context');
    const field = t.classProperty(holder, context);
    const value = run.reactivity.read(
      t.memberExpression(t.thisExpression(), t.cloneNode(holder)),
    );
    const getter = t.classMethod(
      'get',
      t.identifier('context'),
      [],
      t.blockStatement([t.returnStatement(value)]),
    );
    member.replaceWithMultiple([field, getter]);
  }
  lowerChildReads(local, { ...run, reactivity: { hasChildReads: true } });
  lowerElements(local, { ...run, ...source, target: targetOf(run) }, drawnCall);
}

// The outlet value carries the input factory, while the decorated class stays at module scope
function angularOutletValue(name: string, element: string): Expression {
  const props = t.identifier('forwardedProps');
  props.typeAnnotation = t.tsTypeAnnotation(t.tsObjectKeyword());
  const forwarded = t.objectProperty(
    t.identifier('forwardedProps'),
    t.identifier('forwardedProps'),
  );
  forwarded.shorthand = true;
  const inputs = t.objectExpression([
    t.objectProperty(t.identifier('Kept'), t.identifier(element)),
    forwarded,
  ]);
  return t.objectExpression([
    t.objectProperty(t.identifier('component'), t.identifier(name)),
    t.objectProperty(
      t.identifier('inputs'),
      t.arrowFunctionExpression([props], inputs),
    ),
  ]);
}

// Decorated class stays at top level for AOT, while each outlet gets its closed-over `Kept`
function angularOutlet(
  run: IFileRun,
  source: ISource,
  element: string,
  portKept: NonNullable<IFileRun['portKept']>,
) {
  run.runtime.add(PORT_RUNTIME.keptComponent);
  const name = run.program.scope.generateUidIdentifier(`${element}Outlet`).name;
  const type = t.tsIndexedAccessType(
    t.tsTypeReference(t.identifier(PORT_RUNTIME.keptComponent)),
    t.tsLiteralType(t.stringLiteral('Kept')),
  );
  const propsType = t.tsTypeLiteral([
    t.tsPropertySignature(t.identifier('Kept'), t.tsTypeAnnotation(type)),
  ]);
  const outlet = portKept({
    ...source,
    program: run.program,
    name,
    element,
    propsType,
    base: undefined,
    open: [],
  });
  const [input] = outlet.body.body;
  if (!t.isClassProperty(input) || !input.decorators?.length)
    return refuse('missing constructor input for a class factory');
  input.override = true;
  input.optional = false;
  input.definite = true;
  input.value = null;
  outlet.body.body = [input];
  run.program.pushContainer('body', outlet);
  return angularOutletValue(name, element);
}

function lowerClassFactory(
  fn: NodePath<FunctionDeclaration>,
  run: IFileRun,
  source: ISource,
): boolean {
  const returned = fn.get('body').get('body').at(-1);
  if (!returned?.isReturnStatement()) return false;
  const result = returned.get('argument');
  if (!result.isIdentifier()) return false;
  const { name } = result.node;
  const local = result.scope.getBinding(name)?.path;
  if (!local?.isClassDeclaration() || local.parentPath.node !== fn.node.body)
    return false;
  if (!extendsReactComponent(local.node.superClass, run.react)) return false;
  const readsChildren =
    Boolean(run.hasRunes) && readsOnlyChild(local, run.react);
  lowerClass(local, run, source);
  fn.node.returnType = null;
  if (run.portKept) {
    result.replaceWith(angularOutlet(run, source, name, run.portKept));
  } else {
    run.runtime.add(PORT_RUNTIME.keptElement);
    const args = readsChildren
      ? [t.identifier(name), t.booleanLiteral(true)]
      : [t.identifier(name)];
    result.replaceWith(
      t.callExpression(t.identifier(PORT_RUNTIME.keptElement), args),
    );
  }
  return true;
}

export function lowerClassDeclaration(
  declaration: NodePath<Statement>,
  run: IFileRun,
  source?: ISource,
): NodePath<Statement> {
  if (
    source &&
    declaration.isFunctionDeclaration() &&
    lowerClassFactory(declaration, run, source)
  ) {
    return declaration;
  }
  if (declaration.isClassDeclaration()) {
    inlineClassMixin(declaration, extendsReactComponent, run.react, source);
  }
  return classAsFunction(
    declaration,
    run.react,
    targetOf(run) === PORT_TARGET.solid,
  );
}
