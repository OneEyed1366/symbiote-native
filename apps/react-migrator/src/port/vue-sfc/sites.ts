// Prints each component a file collected as its own single-file component
import { basename } from 'node:path';
import { PORT_STATUS, PortRefusal, refuse } from '../ledger.ts';
import { dirnameOf } from '../module-imports.ts';
import { sfcDialect } from '../printers.ts';
import { lowerChildReads } from '../react-types.ts';
import { runtimeImportLines } from '../runtime-files.ts';
import { inlineAwareTagResolver } from '../port-tag-resolver.ts';
import {
  dropChildrenMember,
  normalizeBareReactFragments,
  portComponent,
} from './component.ts';
import {
  commonUnionPropsOf,
  declaredPropsOf,
  indexedScrollPropsOf,
  requiredRestPropsOf,
  retargetAssetResolvers,
} from './source-props.ts';
import { expandAdapterOmits } from './adapter-omit.ts';
import type {
  IComponentInput,
  IComponentPort,
  ISfcDialect,
} from './component.ts';
import { lowerViewChoices, pickViewsByAttribute } from './chosen-views.ts';
import type { IPortRuntime, IVueApi } from './hooks.ts';
import { inlineMarkupLocals, lowerBodyRenderHelpers } from './markup-locals.ts';
import { lowerScrollRenderer } from './scroll-renderer.ts';
import { sfcFileName, sfcImportLines } from './sfc-imports.ts';
import type { IPackageState } from './sfc-imports.ts';
import { retypeComponent } from './statements.ts';
import type { IComponentSite, IFileRun } from './statements.ts';

export const TS_EXTENSION = '.ts';

export type ISfcOutput = { name: string; outPath: string; code: string };

export type IFileScope = {
  run: IFileRun;
  state: IPackageState;
  outPath: string;
  localComponents: ReadonlySet<string>;
  internals: Set<string>;
  sfcRuntime: Set<IPortRuntime>;
};

// Kept apart from `sfcFor`: the source is rewritten before it is read as a component
// Kept apart so `portSite` stays readable: normalizes fragments, helpers, and tag views
function lowerSiteViews(input: IComponentInput, dialect: ISfcDialect) {
  const { fn, rules, tagOf } = input;
  normalizeBareReactFragments(fn);
  const views = lowerViewChoices({ fn, react: rules.react, tagOf }, true);
  lowerBodyRenderHelpers(fn, views, rules, !dialect.isTemplateUnwrapping);
  if (dialect.isChildrenSlot) lowerScrollRenderer(fn, views, rules.vueApis);
  // Svelte takes no value as a tag name, where Vue's template does
  if (!dialect.isChildrenSlot) pickViewsByAttribute(fn, views);
  return views;
}

function portSite(
  site: IComponentSite,
  input: IComponentInput,
  scope: IFileScope,
  dialect: ISfcDialect,
) {
  const { run, state } = scope;
  const typeSource = {
    file: run.file,
    readFile: state.readFile,
    siblings: state.siblings,
  };
  const commonUnionProps = dialect.isChildrenSlot
    ? commonUnionPropsOf(input, typeSource)
    : undefined;
  const indexedProps = dialect.isChildrenSlot
    ? indexedScrollPropsOf(input, typeSource)
    : undefined;
  const declaredProps = dialect.isChildrenSlot
    ? declaredPropsOf(input, typeSource)
    : undefined;
  const refusedTypes = new Set(
    run.entries
      .filter(entry => entry.status === PORT_STATUS.refused)
      .map(entry => entry.name),
  );
  const source = {
    ...typeSource,
    commonUnionProps,
    indexedProps,
    declaredProps,
    refusedTypes,
  };
  expandAdapterOmits(input.fn, state.adapterModule);
  inlineMarkupLocals(input.fn, input.rules.react);
  lowerChildReads(input.fn, input.rules);
  if (dialect.isChildrenSlot) dropChildrenMember(input.fn);
  retypeComponent({ ...run, reactivity: input.rules.reactivity }, site);
  const views = lowerSiteViews(input, dialect);
  const requiredRestProps = dialect.isChildrenSlot
    ? requiredRestPropsOf(input, typeSource)
    : undefined;
  return portComponent(
    { ...input, source, tagOf: views, requiredRestProps },
    dialect,
  );
}

// Import printing belongs with the script, where its value and type references are known
function componentScript(
  port: IComponentPort,
  site: {
    dialect: ISfcDialect;
    outPath: string;
    target: IPackageState['target'];
  },
  helpers: {
    vueApis: ReadonlySet<IVueApi>;
    runtime: ReadonlySet<IPortRuntime>;
  },
  imported: string[],
): string {
  const { dialect, outPath, target } = site;
  const lines = [
    ...dialect.importLines(helpers.vueApis, port.typeNames),
    ...runtimeImportLines(helpers.runtime, outPath, target),
    ...imported,
  ];
  const render =
    dialect.extension === '.vue' && port.template === ''
      ? 'defineOptions({ render: () => null });\n'
      : '';
  const attribute = dialect.extension === '.vue' ? 'generic' : 'generics';
  const tag = port.generics
    ? dialect.scriptTag.replace(/>$/, ` ${attribute}="${port.generics}">`)
    : dialect.scriptTag;
  return `${tag}\n${lines.join('\n')}\n\n${render}${port.setup}</script>\n`;
}

// Resolve imports together to keep the checks for unported names out of file emission
function resolveSfcImports(
  scope: IFileScope,
  port: IComponentPort,
  self: string,
  dependencies: {
    nativeLocals: Set<string>;
    tagNames: Set<string>;
    runtime: ReadonlySet<IPortRuntime>;
    dialect: ISfcDialect;
  },
) {
  const { nativeLocals, tagNames, runtime, dialect } = dependencies;
  const { run, state } = scope;
  const names = new Set([...port.programNames, ...tagNames]);
  // The port's own helpers keep the names `react` gave them
  for (const name of [self, ...runtime]) names.delete(name);
  const reactLeft = [...names].find(name => run.react.has(name));
  if (reactLeft !== undefined)
    refuse(`React API ${reactLeft} has no rule in a component`);
  const moduleSpecifier = `./${basename(scope.outPath, TS_EXTENSION)}`;
  const sfcScope = {
    file: run.file,
    program: run.program,
    state,
    nativeLocals,
    tagNames,
    moduleSpecifier,
  };
  const imports = sfcImportLines(names, {
    ...sfcScope,
    ...dialect,
    ...port,
    localComponents: new Set(
      [...scope.localComponents].filter(name => name !== self),
    ),
  });
  for (const name of imports.fromModule) scope.internals.add(name);
  return imports;
}

function sfcFor(site: IComponentSite, scope: IFileScope): ISfcOutput {
  const { run, state } = scope;
  const nativeLocals = new Set<string>();
  const tagNames = new Set<string>();
  const vueApis = new Set<IVueApi>();
  const dialect = sfcDialect(state.target);
  const rules = {
    react: run.react,
    vueApis,
    runtime: new Set<IPortRuntime>(),
    reactivity: dialect.reactivity(vueApis),
  };
  const tagOf = inlineAwareTagResolver(
    { file: run.file, program: run.program, state },
    nativeLocals,
    tagNames,
  );
  const port = portSite(
    site,
    { fn: site.fn, program: run.program, rules, tagOf },
    scope,
    dialect,
  );
  const imports = resolveSfcImports(scope, port, site.name, {
    nativeLocals,
    tagNames,
    runtime: rules.runtime,
    dialect,
  });
  const outPath =
    dirnameOf(scope.outPath) +
    sfcFileName(site.name, scope.outPath, dialect.extension);
  for (const name of rules.runtime) scope.sfcRuntime.add(name);
  const script = componentScript(
    port,
    { dialect, outPath, target: state.target },
    rules,
    imports.lines,
  );
  run.entries.push({
    file: run.file,
    name: site.name,
    status: PORT_STATUS.ported,
    notes: port.notes,
  });
  const template = port.template === '' ? '' : `\n${port.template}`;
  return {
    name: site.name,
    outPath,
    code: `${imports.moduleScript}${script}${template}`.replace(/\n+$/, '\n'),
  };
}

export function portSites(scope: IFileScope): ISfcOutput[] {
  retargetAssetResolvers(scope.run.program);
  return scope.run.components.flatMap(site => {
    try {
      return [sfcFor(site, scope)];
    } catch (error) {
      if (!(error instanceof PortRefusal)) throw error;
      const entry = {
        file: scope.run.file,
        name: site.name,
        status: PORT_STATUS.refused,
      };
      scope.run.entries.push({ ...entry, reason: error.message, notes: [] });
      return [];
    }
  });
}
