// What a JSX tag of the source names: a host tag, a native view, a context Provider or a component
import type { JSXElement } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import type { IModuleFile } from './module-imports.ts';
import { nativeSpecOf } from './native-views.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';
import { TAG_KIND, kebab } from './vue-sfc/template.ts';
import type { ITag } from './vue-sfc/template.ts';

const PROVIDER = 'Provider';

type ITagSource = Pick<IModuleFile, 'file' | 'program' | 'state'>;

// A react-native primitive the adapter ships no component for is written as its host tag
function intrinsicTagOf(source: ITagSource, local: string): string | null {
  const binding = source.program.scope.getBinding(local);
  const specifier = binding?.path.node;
  const declaration = binding?.path.parentPath?.node;
  if (!t.isImportSpecifier(specifier) || !t.isImportDeclaration(declaration)) return null;
  const imported = importedNameOf(specifier);
  const isReactNative = declaration.source.value === REACT_NATIVE_MODULE;
  if (!isReactNative || source.state.adapterExports.has(imported)) return null;
  const tag = kebab(imported).replace(/^-/, '');
  return source.state.intrinsicTags.has(tag) ? tag : null;
}

export function tagResolver(source: ITagSource, nativeLocals: Set<string>, tagNames: Set<string>) {
  return (name: JSXElement['openingElement']['name']): ITag => {
    if (t.isJSXMemberExpression(name)) {
      const isProvider = t.isJSXIdentifier(name.object) && name.property.name === PROVIDER;
      if (!isProvider || !t.isJSXIdentifier(name.object)) return refuse('JSX member tag');
      return { kind: TAG_KIND.provider, context: name.object.name };
    }
    if (!t.isJSXIdentifier(name)) return refuse('namespaced JSX tag');
    const intrinsic = intrinsicTagOf(source, name.name);
    if (intrinsic !== null) return { kind: TAG_KIND.component, name: intrinsic };
    tagNames.add(name.name);
    const view = nativeSpecOf(source.file, name.name, source.state.readFile)?.viewName ?? null;
    if (view === null) return { kind: TAG_KIND.component, name: name.name };
    nativeLocals.add(name.name);
    return { kind: TAG_KIND.native, viewName: view };
  };
}
