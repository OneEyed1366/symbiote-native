// One source file of the package for the React adapter: upstream's code, a native view's JSX aside
import type { IModuleFile } from '../module-imports.ts';
import { babelTypes as t, parseFile, someNode } from '../../source-graph.ts';
import { printJavaScript, printModule } from '../codegen.ts';
import type { IPortEntry } from '../ledger.ts';
import {
  retargetLibraryImports,
  retargetNativeImports,
} from '../module-imports.ts';
import { NAMESPACE, REACT_MODULE, TYPE_ONLY } from '../react-shapes.ts';
import { retypeReactHostRefs } from '../react-types.ts';
import { retargetReactAnimatedScrollTypes } from '../react-animated-scroll-types.ts';
import { prepareNativeReferences } from './native-animated-refs.ts';
import {
  inlineAwareTagResolver,
  lowerInlineNativeDeclarations,
} from '../port-tag-resolver.ts';
import type { IPortedFile } from '../vue-sfc/port-file.ts';
type IPackageState = IModuleFile['state'];
import { guarded, programOf, reactBindings } from '../vue-sfc/statements.ts';
import { bindViewNames, nativeViewsOf } from '../vue-tsx/sites.ts';
import { reactViewVisitor } from './views.ts';
import { prepareFlowViews, projectFlowViewImports } from './flow.ts';
import { repairLottieTypes } from './lottie-types.ts';
import {
  dropAnimatedComponentTypeArgs,
  keepRnFlatListForScrollWrapper,
  narrowViewPropsMember,
  projectTouchableWithoutFeedbackProps,
  retargetPressHandlers,
  retypeAnimatedComponentTypes,
  retypeLocalHostComponentRefs,
  loosenMergedCreateProps,
  wrapNativeViewAnimatedArgs,
} from './press-handler.ts';

const CREATE_ELEMENT = 'createElement';

function addCreateElementImport(
  program: IModuleFile['program'],
  create: Parameters<typeof wrapNativeViewAnimatedArgs>[2],
): void {
  const specifier = t.importSpecifier(create, t.identifier(CREATE_ELEMENT));
  program.unshiftContainer(
    'body',
    t.importDeclaration([specifier], t.stringLiteral(REACT_MODULE)),
  );
}

function bindNativeViews(
  module: IModuleFile,
  nativeLocals: ReadonlySet<string>,
  viewOf: ReturnType<typeof nativeViewsOf>,
  create: Parameters<typeof wrapNativeViewAnimatedArgs>[2],
): void {
  const { program, state, outPath } = module;
  if (nativeLocals.size === 0) {
    const hasCall = someNode(
      program.node,
      node =>
        t.isCallExpression(node) &&
        t.isIdentifier(node.callee, { name: create.name }),
    );
    if (hasCall) addCreateElementImport(program, create);
    return;
  }
  const viewQueries: {
    node: import('@babel/types').TSTypeQuery;
    name: string;
  }[] = [];
  program.traverse({
    TSTypeQuery(path) {
      if (
        path.node.extra?.viewNameQuery === true &&
        t.isIdentifier(path.node.exprName)
      )
        viewQueries.push({ node: path.node, name: path.node.exprName.name });
    },
  });
  bindViewNames(program, nativeLocals, {
    viewOf,
    state,
    outPath,
    isHeld: true,
  });
  for (const query of viewQueries)
    query.node.exprName = t.identifier(query.name);
  wrapNativeViewAnimatedArgs(program, nativeLocals, create);
  addCreateElementImport(program, create);
}

// Primitives become host tags and native views calls by name. A statement no rule covers is
// left out, and the returned ledger says why
function rewriteViews(module: IModuleFile): IPortEntry[] {
  const { file, program, state } = module;
  const create = program.scope.hasBinding(CREATE_ELEMENT)
    ? program.scope.generateUidIdentifier(CREATE_ELEMENT)
    : t.identifier(CREATE_ELEMENT);
  const react = reactBindings(program, true);
  prepareFlowViews(program, react);
  const nativeLocals = new Set<string>();
  const tagOf = inlineAwareTagResolver(module, nativeLocals, new Set());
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
  retypeLocalHostComponentRefs(program, react, state.adapterModule, {
    file,
    readFile: state.readFile,
  });
  bindNativeViews(module, nativeLocals, viewOf, create);
  lowerInlineNativeDeclarations(program);
  return ledger.entries;
}

export { prepareClassRefs, preparePressHandlers } from './class-refs.ts';

function reactExports(program: IModuleFile['program']): IPortedFile['exports'] {
  const values: string[] = [];
  const types: string[] = [];
  for (const statement of program.node.body) {
    if (!t.isExportNamedDeclaration(statement)) continue;
    const into = statement.exportKind === TYPE_ONLY ? types : values;
    if (statement.declaration) {
      const bindings = t.getOuterBindingIdentifiers(statement.declaration);
      into.push(...Object.keys(bindings));
    }
    const specifiers = statement.specifiers.filter(item =>
      t.isExportSpecifier(item),
    );
    for (const specifier of specifiers) {
      if (!t.isIdentifier(specifier.exported)) continue;
      const names = specifier.exportKind === TYPE_ONLY ? types : into;
      names.push(specifier.exported.name);
    }
  }
  return { values, types, components: [] };
}

function projectNativeEventTypes(program: IModuleFile['program']): void {
  program.traverse({
    TSImportType(path) {
      const { argument, qualifier, typeParameters } = path.node;
      if (!t.isStringLiteral(argument, { value: 'react-native' })) return;
      if (!t.isIdentifier(qualifier, { name: 'NativeSyntheticEvent' })) return;
      if (!t.isTSInferType(typeParameters?.params[0])) return;
      if (!path.parentPath.isTSConditionalType()) return;
      const { checkType } = path.parentPath.node;
      if (!t.isTSTypeReference(checkType)) return;
      if (!t.isIdentifier(checkType.typeName, { name: 'Event' })) return;
      if (!path.findParent(parent => parent.isTSMappedType())) return;
      const property = t.tsPropertySignature(
        t.identifier('nativeEvent'),
        t.tsTypeAnnotation(t.cloneNode(typeParameters.params[0], true)),
      );
      path.replaceWith(t.tsTypeLiteral([property]));
    },
  });
}

export function portReactFile(
  file: string,
  state: IPackageState,
  ast = parseFile(file),
): IPortedFile {
  const program = programOf(ast);
  const outPath = state.outPathOf(file);
  repairLottieTypes(program);
  prepareNativeReferences(program, file, state);
  dropAnimatedComponentTypeArgs(program);
  const entries = rewriteViews({ file, program, state, outPath });
  retargetPressHandlers(program, state.intrinsicTags);
  retypeAnimatedComponentTypes(program);
  retargetNativeImports(program, state, file);
  projectNativeEventTypes(program);
  keepRnFlatListForScrollWrapper(program, state.adapterModule);
  narrowViewPropsMember(program, state.adapterModule, 'ref');
  projectTouchableWithoutFeedbackProps(program, state.adapterModule);
  retargetLibraryImports({ file, program, state, outPath });
  retargetReactAnimatedScrollTypes(program);
  const runtime = projectFlowViewImports({ file, program, state, outPath });
  loosenMergedCreateProps(program);
  const print = outPath.endsWith('.js') ? printJavaScript : printModule;
  return {
    outPath,
    moduleCode: `${print(ast)}\n`,
    sfcs: [],
    exports: reactExports(program),
    entries,
    runtime,
  };
}
