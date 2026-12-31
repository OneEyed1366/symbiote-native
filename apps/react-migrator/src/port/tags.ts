// What a JSX tag of the source names: a host tag, a native view, a context Provider or a component
import type { JSXElement } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import type { IModuleFile } from './module-imports.ts';
import { nativeSpecOf } from './native-views.ts';
import { importedType } from './codegen.ts';
import { isNativeImport } from './native-value-imports.ts';
import { exposesHandle, exposesKeptClass } from './package-facts.ts';
import { PORT_TARGET } from './targets.ts';
import {
  REACT_NATIVE_MODULE,
  relativeSpecifier,
} from './vue-sfc/sfc-imports.ts';
import { TAG_KIND, kebab } from './vue-sfc/template.ts';
import type { ITag } from './vue-sfc/template.ts';

const PROVIDER = 'Provider';

type ITagSource = Pick<IModuleFile, 'file' | 'program' | 'state'>;

// A react-native primitive the adapter ships no component for is written as its host tag
// Angular writes every one by tag: its `View` component exists only for the adapter's own templates
function intrinsicTagOf(source: ITagSource, local: string): string | null {
  const binding = source.program.scope.getBinding(local);
  const specifier = binding?.path.node;
  const declaration = binding?.path.parentPath?.node;
  if (!t.isImportSpecifier(specifier) || !t.isImportDeclaration(declaration))
    return null;
  const imported = importedNameOf(specifier);
  const isReactNative = declaration.source.value === REACT_NATIVE_MODULE;
  // The adapter exports the ripple factories, but the wrapper itself is a host tag
  // `Image` and the touchable factory export values that are not JSX components: Image's is statics
  const isComponent =
    imported !== 'TouchableNativeFeedback' &&
    imported !== 'Image' &&
    source.state.adapterExports.has(imported) &&
    source.state.target !== PORT_TARGET.angular;
  if (!isReactNative || isComponent) return null;
  const tag = kebab(imported).replace(/^-/, '');
  return source.state.intrinsicTags.has(tag) ? tag : null;
}

export function tagResolver(
  source: ITagSource,
  nativeLocals: Set<string>,
  tagNames: Set<string>,
) {
  return (name: JSXElement['openingElement']['name']): ITag => {
    if (t.isJSXMemberExpression(name)) {
      const isProvider =
        t.isJSXIdentifier(name.object) && name.property.name === PROVIDER;
      if (!isProvider || !t.isJSXIdentifier(name.object))
        return refuse('JSX member tag');
      return { kind: TAG_KIND.provider, context: name.object.name };
    }
    if (!t.isJSXIdentifier(name)) return refuse('namespaced JSX tag');
    const intrinsic = intrinsicTagOf(source, name.name);
    if (intrinsic !== null)
      return {
        kind: TAG_KIND.component,
        name: intrinsic,
        propsType: isNativeImport(source.program.scope, name.name, 'View')
          ? importedType(source.state.adapterModule, 'IViewProps')
          : undefined,
      };
    tagNames.add(name.name);
    const spec = nativeSpecOf(source.file, name.name, source.state.readFile);
    if (spec === null) {
      const declaration = source.program.scope.getBinding(name.name)?.path
        .parentPath?.node;
      const hasHandle = exposesHandle(source.file, name.name, declaration);
      const isKeptClass = exposesKeptClass(source.file, name.name, declaration);
      const propsType = isNativeImport(source.program.scope, name.name, 'View')
        ? importedType(source.state.adapterModule, 'IViewProps')
        : undefined;
      return {
        kind: TAG_KIND.component,
        name: name.name,
        hasHandle,
        isKeptClass,
        propsType,
      };
    }
    nativeLocals.add(name.name);
    const view = { kind: TAG_KIND.native, viewName: spec.viewName };
    if (spec.propsType === null) return view;
    const { outPathOf } = source.state;
    const path = relativeSpecifier(
      outPathOf(source.file),
      outPathOf(spec.specFile),
    );
    const module = t.stringLiteral(path.replace(/\.ts$/, ''));
    return {
      ...view,
      propsType: t.tsImportType(module, t.identifier(spec.propsType)),
    };
  };
}
