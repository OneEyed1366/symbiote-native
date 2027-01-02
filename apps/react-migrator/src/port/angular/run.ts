// What the Angular target does with a parsed file: signals, `inject*` names, static classes
import { apiRun } from '../api-run.ts';
import { inlineMarkupLocals } from '../vue-sfc/markup-locals.ts';
import type { ITargetRun } from '../vue-sfc/statements.ts';
import { unwrapAngularAnimatedWrappers } from './animated-wrapper.ts';
import { portAngularComponent } from './component.ts';
import { lowerAngularContextProviders } from './context-provider.ts';
import { portKeptComponent } from './emit-kept-component.ts';
import { portAngularFactoryCalls } from './factory-call.ts';
import { portAngularConsumer, portAngularFactory } from './factory.ts';
import { renameHooks } from './hook-names.ts';
import { alignAngularNativeCommandRefs } from './native-command-refs.ts';
import { runAngularPostPasses } from './post-passes.ts';
import { retainReactComponentTypes } from './react-component-type.ts';
import { angularImportLines, angularReactivity } from './reactivity.ts';
import { lowerAngularScrollRenderers } from './scroll-renderer.ts';

export function angularRun(): ITargetRun {
  const { apis, run } = apiRun({
    reactivity: angularReactivity,
    factory: portAngularFactory,
    importLines: angularImportLines,
    // Markup a local holds is written where it is drawn, before the component is read
    component: (site, componentApis) => {
      const program = site.fn.scope.getProgramParent().path;
      if (program.isProgram()) {
        retainReactComponentTypes(program);
        unwrapAngularAnimatedWrappers(program, site.file, site.readFile);
      }
      lowerAngularContextProviders(site.fn, site.file, site.readFile);
      inlineMarkupLocals(site.fn, site.rules.react);
      lowerAngularScrollRenderers(site.fn, site.tagOf);
      return portAngularComponent(site, componentApis);
    },
  });
  return {
    ...run,
    hasJsxExpressions: false,
    portConsumer: (name, context) => portAngularConsumer(name, context, apis),
    portFactoryCalls: (program, file, readFile) => {
      retainReactComponentTypes(program);
      unwrapAngularAnimatedWrappers(program, file, readFile);
      alignAngularNativeCommandRefs(program, file, readFile);
      portAngularFactoryCalls(program, file, readFile, apis);
      runAngularPostPasses(program, file, readFile);
    },
    portKept: parts => portKeptComponent(parts, apis),
    renameHooks,
  };
}
