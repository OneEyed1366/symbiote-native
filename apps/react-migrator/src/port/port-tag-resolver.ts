// The shared JSX tag resolver plus inline `requireNativeComponent` locals as native view tags
import type { JSXElement } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { tagResolver } from './tags.ts';
import { TAG_KIND } from './vue-sfc/template.ts';
import { inlineNativeSpecOf } from './inline-native-view.ts';
export { lowerInlineNativeDeclarations } from './inline-native-view.ts';

type ITagSource = Parameters<typeof tagResolver>[0];

export function inlineAwareTagResolver(
  source: ITagSource,
  nativeLocals: Set<string>,
  tagNames: Set<string>,
): ReturnType<typeof tagResolver> {
  const base = tagResolver(source, nativeLocals, tagNames);
  return (name: JSXElement['openingElement']['name']) => {
    if (t.isJSXIdentifier(name)) {
      const spec = inlineNativeSpecOf(source.program, source.file, name.name);
      if (spec !== null) {
        nativeLocals.add(name.name);
        return { kind: TAG_KIND.native, viewName: spec.viewName };
      }
    }
    return base(name);
  };
}
