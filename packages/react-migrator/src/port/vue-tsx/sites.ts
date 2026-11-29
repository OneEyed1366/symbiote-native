// The components of one file, each ported where it stood in the file's own module
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { PORT_STATUS, PortRefusal } from '../ledger.ts';
import { nativeSpecOf } from '../native-views.ts';
import type { INativeSpec } from '../native-views.ts';
import { TYPE_ONLY, relativeSpecifier } from '../vue-sfc/sfc-imports.ts';
import type { IPackageState } from '../vue-sfc/sfc-imports.ts';
import type { IComponentSite, IFileRun } from '../vue-sfc/statements.ts';
import type { ITag } from '../vue-sfc/template.ts';
import type { ITsxPort, ITsxPrinter } from './component.ts';

export type ITagOfFor = (nativeLocals: Set<string>) => (name: JSXElement['openingElement']['name']) => ITag;

type INativeView = { spec: INativeSpec; propsAlias: string | null };
type ISitesModule = Pick<IFileRun, 'file' | 'program'>;

// The import stays bare for the view config its module registers
function keepBareImport(program: ISitesModule['program'], local: string): NodePath<ImportDeclaration> | null {
  const declaration = program.scope.getBinding(local)?.path.parentPath;
  if (!declaration?.isImportDeclaration()) return null;
  declaration.node.specifiers = declaration.node.specifiers.filter((each) => each.local.name !== local);
  return declaration;
}

// A handler is typed off the spec's props; an import no handler used is pruned later
function importPropsType(declaration: NodePath<ImportDeclaration>, view: INativeView, specifier: string): void {
  if (view.propsAlias === null || view.spec.propsType === null) return;
  const imported = t.importSpecifier(t.identifier(view.propsAlias), t.identifier(view.spec.propsType));
  const typeImport = t.importDeclaration([imported], t.stringLiteral(specifier));
  typeImport.importKind = TYPE_ONLY;
  declaration.insertBefore(typeImport);
}

// Each native local is resolved once: its spec, and a free name for its props type in this module
export function nativeViewsOf(run: ISitesModule, state: IPackageState) {
  const views = new Map<string, INativeView | null>();
  return (local: string): INativeView | null => {
    if (views.has(local)) return views.get(local) ?? null;
    const spec = nativeSpecOf(run.file, local, state.readFile);
    const propsAlias = spec?.propsType ? run.program.scope.generateUid(`${local}Props`) : null;
    const view = spec === null ? null : { spec, propsAlias };
    views.set(local, view);
    return view;
  };
}

export type IViewNames = {
  viewOf: ReturnType<typeof nativeViewsOf>;
  state: IPackageState;
  outPath: string;
  // A class names its view in the template. In JSX the view name takes the local it had
  isHeld: boolean;
};

export function bindViewNames(program: ISitesModule['program'], locals: Iterable<string>, names: IViewNames) {
  const { viewOf, state, outPath, isHeld } = names;
  for (const local of locals) {
    const view = viewOf(local);
    const declaration = view === null ? null : keepBareImport(program, local);
    if (view === null || declaration === null) continue;
    const specifier = relativeSpecifier(outPath, state.outPathOf(view.spec.specFile)).replace(/\.ts$/, '');
    importPropsType(declaration, view, specifier);
    if (!isHeld) continue;
    const held = t.variableDeclarator(t.identifier(local), t.stringLiteral(view.spec.viewName));
    declaration.insertAfter(t.variableDeclaration('const', [held]));
  }
}

export type ITsxSitesOptions = { tagOfFor: ITagOfFor; state: IPackageState; outPath: string; print: ITsxPrinter };

// Puts the port where the component stood and says whether it is JSX
function placePort(site: IComponentSite, { component, helpers = [] }: ITsxPort): boolean {
  const declaration = t.isClassDeclaration(component)
    ? component
    : t.variableDeclaration('const', [t.variableDeclarator(t.identifier(site.name), component)]);
  const placed = site.isExported ? t.exportNamedDeclaration(declaration) : declaration;
  site.statement.replaceWithMultiple([...helpers, placed]);
  return !t.isClassDeclaration(component);
}

// Returns whether the module now holds JSX, so it is written as `.tsx`
export function portTsxSites(run: IFileRun, { tagOfFor, state, outPath, print }: ITsxSitesOptions) {
  const rules = { react: run.react, vueApis: run.moduleApis, runtime: run.runtime, reactivity: run.reactivity };
  const nativeLocals = new Set<string>();
  const viewOf = nativeViewsOf(run, state);
  const nativePropsOf = (local: string): string | null => viewOf(local)?.propsAlias ?? null;
  const source = { rules, nativePropsOf, file: run.file, readFile: state.readFile };
  let hasJsx = false;
  for (const site of run.components) {
    try {
      const port = print({ ...source, name: site.name, fn: site.fn, tagOf: tagOfFor(nativeLocals) });
      hasJsx = placePort(site, port) || hasJsx;
      run.entries.push({ file: run.file, name: site.name, status: PORT_STATUS.ported, notes: port.notes });
    } catch (error) {
      if (!(error instanceof PortRefusal)) throw error;
      const entry = { file: run.file, name: site.name, status: PORT_STATUS.refused };
      run.entries.push({ ...entry, reason: error.message, notes: [] });
      site.statement.remove();
    }
  }
  bindViewNames(run.program, nativeLocals, { viewOf, state, outPath, isHeld: hasJsx });
  return hasJsx;
}
