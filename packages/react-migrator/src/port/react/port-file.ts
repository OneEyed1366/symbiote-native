// One source file of the package for the React adapter: upstream's code, a native view's JSX aside
import type { IModuleFile } from '../module-imports.ts';
import { babelTypes as t, parseFile } from '../../source-graph.ts';
import { printModule } from '../codegen.ts';
import type { IPortEntry } from '../ledger.ts';
import {
  retargetLibraryImports,
  retargetNativeImports,
} from '../module-imports.ts';
import { NAMESPACE, REACT_MODULE } from '../react-shapes.ts';
import { retypeReactHostRefs } from '../react-types.ts';
import { tagResolver } from '../tags.ts';
import type { IPortedFile } from '../vue-sfc/port-file.ts';
type IPackageState = IModuleFile['state'];
import { guarded, programOf, reactBindings } from '../vue-sfc/statements.ts';
import { bindViewNames, nativeViewsOf } from '../vue-tsx/sites.ts';
import { reactViewVisitor } from './views.ts';
import { prepareFlowViews, projectFlowViewImports } from './flow.ts';
import { repairLottieTypes } from './lottie-types.ts';

const CREATE_ELEMENT = 'createElement';

// Primitives become host tags and native views calls by name. A statement no rule covers is
// left out, and the returned ledger says why
function rewriteViews(module: IModuleFile): IPortEntry[] {
  const { file, program, state, outPath } = module;
  const create = program.scope.hasBinding(CREATE_ELEMENT)
    ? program.scope.generateUidIdentifier(CREATE_ELEMENT)
    : t.identifier(CREATE_ELEMENT);
  const react = reactBindings(program, true);
  prepareFlowViews(program, react);
  const nativeLocals = new Set<string>();
  const tagOf = tagResolver(module, nativeLocals, new Set());
  const viewOf = nativeViewsOf(module, state);
  const views = reactViewVisitor({
    adapter: state.adapterModule,
    tagOf,
    viewOf,
    create,
    react,
  });
  const ledger: Parameters<typeof guarded>[0] = {
    file,
    components: [],
    entries: [],
  };
  for (const statement of program.get('body')) {
    guarded(ledger, statement, () => {
      statement.traverse(views);
      return [];
    });
  }
  const ambientReact = 'React';
  if (!program.scope.hasBinding(ambientReact))
    react.set(ambientReact, NAMESPACE);
  retypeReactHostRefs(program, nativeLocals, react, state.adapterModule);
  if (nativeLocals.size === 0) return ledger.entries;
  bindViewNames(program, nativeLocals, {
    viewOf,
    state,
    outPath,
    isHeld: true,
  });
  const specifier = t.importSpecifier(create, t.identifier(CREATE_ELEMENT));
  program.unshiftContainer(
    'body',
    t.importDeclaration([specifier], t.stringLiteral(REACT_MODULE)),
  );
  return ledger.entries;
}

export { prepareClassRefs } from './class-refs.ts';

export function portReactFile(
  file: string,
  state: IPackageState,
  ast = parseFile(file),
): IPortedFile {
  const program = programOf(ast);
  const outPath = state.outPathOf(file);
  repairLottieTypes(program);
  const entries = rewriteViews({ file, program, state, outPath });
  retargetNativeImports(program, state);
  retargetLibraryImports({ file, program, state, outPath });
  const runtime = projectFlowViewImports({ file, program, state, outPath });
  return {
    outPath,
    moduleCode: `${printModule(ast)}\n`,
    sfcs: [],
    exports: { values: [], types: [], components: [] },
    entries,
    runtime,
  };
}
