import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { nativeSpecOf } from './native-views.ts';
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
  owner.referencesImport('react-native-reanimated', 'default');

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

// The engine binds animated values on the native node itself
export function lowerAnimatedNativeTags(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  lowerNativeFactoryHosts(program, file, state);
  retargetVueReanimatedRequire(program, state.target);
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
