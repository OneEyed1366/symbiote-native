import type { NodePath } from '@babel/traverse';
import type { Node, Program, Statement } from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../source-graph.ts';
import { exportTarget, importOf, nativeSpecOf } from './native-views.ts';
import { unwrapCasts } from './react-shapes.ts';
import { REANIMATED_MODULE } from './reanimated-package.ts';
import { lowerNativeFactoryHosts } from './vue-sfc/native-factory-host.ts';
import { retargetVueReanimatedRequire } from './vue-sfc/reanimated-require.ts';
import { PORT_TARGET } from './targets.ts';
import {
  REACT_NATIVE_MODULE,
  relativeSpecifier,
  type IPackageState,
} from './vue-sfc/sfc-imports.ts';
import { renameTag } from './vue-tsx/component.ts';

const isAnimatedOwner = (owner: NodePath) =>
  owner.referencesImport(REACT_NATIVE_MODULE, 'Animated') ||
  owner.referencesImport(REANIMATED_MODULE, 'default');

export function wrappedView(path: NodePath): string | null {
  if (path.isIdentifier()) return path.node.name;
  if (!path.isCallExpression() || path.node.arguments.length !== 1) return null;
  const callee = path.get('callee');
  if (!callee.isMemberExpression({ computed: false })) return null;
  if (
    !t.isIdentifier(callee.node.property, { name: 'createAnimatedComponent' })
  )
    return null;
  if (!isAnimatedOwner(callee.get('object'))) return null;
  return wrappedView(path.get('arguments')[0]);
}

function isCreateAnimatedCall(body: Statement[], node: Node): boolean {
  const value = unwrapCasts(node);
  if (!t.isCallExpression(value)) return false;
  const { callee } = value;
  if (!t.isMemberExpression(callee, { computed: false })) return false;
  if (
    !t.isIdentifier(callee.property, { name: 'createAnimatedComponent' }) ||
    !t.isIdentifier(callee.object)
  )
    return false;
  const ownerName = callee.object.name;
  const decl = importOf(body, ownerName);
  const spec = decl?.specifiers.find(each => each.local.name === ownerName);
  if (!decl || !spec) return false;
  const isRnAnimated =
    decl.source.value === REACT_NATIVE_MODULE &&
    t.isImportSpecifier(spec) &&
    importedNameOf(spec) === 'Animated';
  const isReanimated =
    decl.source.value === REANIMATED_MODULE && t.isImportDefaultSpecifier(spec);
  return isRnAnimated || isReanimated;
}

function isImportedAnimatedMember(
  file: string,
  localObj: string,
  propName: string,
  state: IPackageState,
): boolean {
  const body = state.readFile(file).program.body;
  const decl = importOf(body, localObj);
  if (
    !decl ||
    decl.source.value === REACT_NATIVE_MODULE ||
    decl.source.value === REANIMATED_MODULE
  )
    return false;
  const spec = decl.specifiers.find(each => each.local.name === localObj);
  const target = resolveModule(file, decl.source.value);
  if (!spec || !target) return false;
  const targetBody = state.readFile(target).program.body;
  const exported = exportTarget(targetBody, importedNameOf(spec));
  if (!exported || !('expression' in exported)) return false;
  const obj = unwrapCasts(exported.expression);
  if (!t.isObjectExpression(obj)) return false;
  const prop = obj.properties.find(
    each =>
      t.isObjectProperty(each) &&
      !each.computed &&
      ((t.isIdentifier(each.key) && each.key.name === propName) ||
        (t.isStringLiteral(each.key) && each.key.value === propName)),
  );
  if (!prop || !t.isObjectProperty(prop) || !t.isExpression(prop.value))
    return false;
  return isCreateAnimatedCall(targetBody, prop.value);
}

function lowerAnimatedMemberTags(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  if (state.target === PORT_TARGET.react) return;
  const aliases = new Map<string, string>();
  const declarations: Statement[] = [];
  program.traverse({
    JSXElement(path) {
      const name = path.get('openingElement').get('name');
      if (!name.isJSXMemberExpression()) return;
      const { object, property } = name.node;
      if (!t.isJSXIdentifier(object) || property.name === 'Provider') return;
      const binding = name.scope.getBinding(object.name);
      if (!binding || binding.scope !== program.scope) return;
      const key = `${object.name}.${property.name}`;
      let alias = aliases.get(key);
      if (!alias) {
        if (!isImportedAnimatedMember(file, object.name, property.name, state))
          return;
        const candidate = `${object.name}${property.name}`;
        alias = program.scope.hasBinding(candidate)
          ? program.scope.generateUidIdentifier(candidate).name
          : candidate;
        aliases.set(key, alias);
        declarations.push(
          t.variableDeclaration('const', [
            t.variableDeclarator(
              t.identifier(alias),
              t.memberExpression(
                t.identifier(object.name),
                t.identifier(property.name),
              ),
            ),
          ]),
        );
      }
      renameTag(path.node, alias);
    },
  });
  if (declarations.length === 0) return;
  const body = program.node.body;
  let insertAt = 0;
  while (insertAt < body.length && t.isImportDeclaration(body[insertAt]))
    insertAt++;
  body.splice(insertAt, 0, ...declarations);
  program.scope.crawl();
}

// The engine binds animated values on the native node itself
export function lowerAnimatedNativeTags(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  lowerNativeFactoryHosts(program, file, state);
  retargetVueReanimatedRequire(program, state.target);
  lowerAnimatedMemberTags(program, file, state);
  program.traverse({
    JSXElement(path) {
      const name = path.get('openingElement').get('name');
      if (!name.isJSXMemberExpression() || name.node.property.name !== 'View')
        return;
      const owner = name.get('object');
      if (
        state.target === PORT_TARGET.react &&
        owner.referencesImport(REACT_NATIVE_MODULE, 'Animated')
      )
        return;
      if (isAnimatedOwner(owner)) renameTag(path.node, 'view');
    },
  });
  if (state.target !== PORT_TARGET.solid && state.target !== PORT_TARGET.svelte)
    return;
  for (const binding of Object.values(program.scope.bindings)) {
    unwrapNativeBinding(binding, file, state);
  }
  if (state.target === PORT_TARGET.svelte)
    lowerNativeDefaultAlias(program, file, state);
}

function lowerNativeDefaultAlias(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  const statement = program
    .get('body')
    .find(path => path.isExportDefaultDeclaration());
  if (!statement?.isExportDefaultDeclaration()) return;
  const exported = statement.node.declaration;
  if (!t.isIdentifier(exported)) return;
  const binding = program.scope.getBinding(exported.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return;
  const { init } = binding.path.node;
  if (!t.isIdentifier(init)) return;
  const spec = nativeSpecOf(file, init.name, state.readFile);
  if (!spec?.propsType) return;
  const source = relativeSpecifier(
    state.outPathOf(file),
    state.outPathOf(spec.specFile),
  );
  const props = binding.scope.generateUidIdentifier('props');
  props.typeAnnotation = t.tsTypeAnnotation(
    t.tsImportType(
      t.stringLiteral(source.replace(/\.ts$/, '')),
      t.identifier(spec.propsType),
    ),
  );
  const view = t.jsxElement(
    t.jsxOpeningElement(
      t.jsxIdentifier(init.name),
      [t.jsxSpreadAttribute(t.identifier(props.name))],
      true,
    ),
    null,
    [],
    true,
  );
  binding.path
    .get('init')
    .replaceWith(t.arrowFunctionExpression([props], view));
  program.scope.crawl();
}

function unwrapNativeBinding(
  binding: import('@babel/traverse').Binding,
  file: string,
  state: IPackageState,
): void {
  const { path, referencePaths } = binding;
  if (!binding.constant || !path.isVariableDeclarator()) return;
  if (!path.parentPath.isVariableDeclaration({ kind: 'const' })) return;
  const init = path.get('init');
  if (!t.isIdentifier(path.node.id) || !init.isCallExpression()) return;
  if (
    !referencePaths.length ||
    !referencePaths.every(ref => ref.isJSXIdentifier())
  )
    return;
  const local = wrappedView(init);
  if (!local || !nativeSpecOf(file, local, state.readFile)) return;
  const spec = binding.scope.getBinding(local);
  if (!spec || referencePaths.some(ref => ref.scope.getBinding(local) !== spec))
    return;
  for (const ref of referencePaths) ref.replaceWith(t.jsxIdentifier(local));
  path.remove();
}
