// Lower top-level `const X = factory(Comp, ...)` calls into static Angular component classes
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  FunctionDeclaration,
  Program,
  Statement,
  VariableDeclaration,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  resolveModule,
  type IReadFile,
} from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import {
  NAMESPACE,
  containsJsx,
  reactBindings,
  reactImportOf,
  type IReactBindings,
} from '../react-shapes.ts';
import { PROPS_OF } from '../react-types.ts';
import { typeDeclarationOf } from '../vue-sfc/sfc-imports.ts';
import { parsedClass } from './parsed-class.ts';
import { ANGULAR_API, type IAngularApi } from './reactivity.ts';

const INPUTS_PROP = 'inputs';

type IFactoryInfo = {
  selector: string;
  paramNames: string[];
  hasTypeParams: boolean;
};

const pascalCase = (name: string): string =>
  name.slice(0, 1).toUpperCase() + name.slice(1);

function paramNameOf(
  param: FunctionDeclaration['params'][number],
): string | null {
  if (t.isIdentifier(param)) return param.name;
  if (t.isAssignmentPattern(param) && t.isIdentifier(param.left)) {
    return param.left.name;
  }
  return null;
}

function exportedFactoryIn(
  body: Statement[],
  exportedName: string,
): FunctionDeclaration | null {
  for (const stmt of body) {
    if (
      exportedName === DEFAULT_EXPORT &&
      t.isExportDefaultDeclaration(stmt) &&
      t.isFunctionDeclaration(stmt.declaration)
    ) {
      return stmt.declaration;
    }
    if (
      t.isExportNamedDeclaration(stmt) &&
      t.isFunctionDeclaration(stmt.declaration) &&
      stmt.declaration.id?.name === exportedName
    ) {
      return stmt.declaration;
    }
  }
  return null;
}

function resolveImportedFactory(
  program: NodePath<Program>,
  calleeName: string,
  file: string,
  readFile: IReadFile,
): IFactoryInfo | null {
  for (const stmt of program.node.body) {
    if (!t.isImportDeclaration(stmt)) continue;
    const spec = stmt.specifiers.find(each => each.local.name === calleeName);
    if (!spec) continue;
    const target = resolveModule(file, stmt.source.value);
    if (target === null) return null;
    const exportedName = importedNameOf(spec);
    const fn = exportedFactoryIn(readFile(target).program.body, exportedName);
    if (!fn || !fn.id || !containsJsx(fn.body)) return null;
    const paramNames = fn.params
      .map(paramNameOf)
      .filter((name): name is string => name !== null);
    if (paramNames.length === 0 || paramNames.length !== fn.params.length) {
      return null;
    }
    return {
      selector: pascalCase(fn.id.name),
      paramNames,
      hasTypeParams:
        t.isTSTypeParameterDeclaration(fn.typeParameters) &&
        fn.typeParameters.params.length > 0,
    };
  }
  return null;
}

function factoryWrapperClass(
  options: {
    name: string;
    className: string;
    calleeLocal: string;
  },
  call: CallExpression,
  factory: IFactoryInfo,
) {
  const { name, className, calleeLocal } = options;
  const args = call.arguments.filter(t.isExpression);
  if (args.length === 0 || args.length !== call.arguments.length) return null;
  if (args.length > factory.paramNames.length) return null;

  const bindings = ['[inputs]="forwardedProps"'];
  const fields = ['@Input() forwardedProps?: Record<string, unknown>;'];
  for (let i = 0; i < args.length; i++) {
    const fieldName = i === 0 ? 'component' : factory.paramNames[i];
    const arg = args[i];
    if (!fieldName || !arg) continue;
    bindings.push(`[${fieldName}]="${fieldName}"`);
    fields.push(`readonly ${fieldName} = ${printCode(arg)};`);
  }

  const template = `<${factory.selector} #wrapper ${bindings.join(' ')}><ng-content /></${factory.selector}>`;
  return parsedClass([
    '@Component({',
    `  selector: '${name}',`,
    '  standalone: true,',
    `  imports: [${calleeLocal}],`,
    `  template: '${template}',`,
    '})',
    `class ${className} {`,
    ...fields.map(line => `  ${line}`),
    "  @ViewChild('wrapper') private wrapper?: { instance?: unknown };",
    '  get instance(): unknown { return this.wrapper?.instance ?? null; }',
    '}',
  ]);
}

function extractSingleCall(
  stmt: NodePath<Statement>,
): { decl: VariableDeclaration; isExported: boolean } | null {
  if (stmt.isVariableDeclaration() && stmt.node.declarations.length === 1) {
    return { decl: stmt.node, isExported: false };
  }
  if (!stmt.isExportNamedDeclaration()) return null;
  const { declaration } = stmt.node;
  if (
    t.isVariableDeclaration(declaration) &&
    declaration.declarations.length === 1
  ) {
    return { decl: declaration, isExported: true };
  }
  return null;
}

type ICallContext = {
  program: NodePath<Program>;
  file: string;
  readFile: IReadFile;
  apis: Set<IAngularApi>;
  cache: Map<string, IFactoryInfo | null>;
};

function hasDecoratorImport(program: NodePath<Program>, name: string): boolean {
  return program.node.body.some(stmt => {
    const decl = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
    if (!t.isClassDeclaration(decl)) return false;
    return (decl.decorators ?? []).some(decorator => {
      if (!t.isCallExpression(decorator.expression)) return false;
      const [config] = decorator.expression.arguments;
      if (!t.isObjectExpression(config)) return false;
      return config.properties.some(
        prop =>
          t.isObjectProperty(prop) &&
          t.isIdentifier(prop.key, { name: 'imports' }) &&
          t.isArrayExpression(prop.value) &&
          prop.value.elements.some(el => t.isIdentifier(el, { name })),
      );
    });
  });
}

function factoryReplacement(
  name: string,
  className: string,
  cls: ReturnType<typeof parsedClass>,
  flags: { shouldExport: boolean; hasTypeCollision: boolean },
) {
  if (!flags.hasTypeCollision) {
    return [flags.shouldExport ? t.exportNamedDeclaration(cls) : cls];
  }
  const valueAlias = t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(name), t.identifier(className)),
  ]);
  return [
    cls,
    flags.shouldExport ? t.exportNamedDeclaration(valueAlias) : valueAlias,
  ];
}

type ILoweredFactory = {
  name: string;
  calleeName: string;
  typeParameters: CallExpression['typeParameters'];
  hasTypeParams: boolean;
};

function isReactComponentProps(
  typePath: NodePath<import('@babel/types').TSTypeReference>,
  react: IReactBindings,
): boolean {
  const { typeName } = typePath.node;
  if (t.isTSQualifiedName(typeName)) {
    return (
      t.isIdentifier(typeName.left) &&
      t.isIdentifier(typeName.right, { name: PROPS_OF }) &&
      reactImportOf(typePath, typeName.left.name, react) === NAMESPACE
    );
  }
  return (
    t.isIdentifier(typeName) &&
    reactImportOf(typePath, typeName.name, react) === PROPS_OF
  );
}

// Lowered factory wrappers are Angular classes, so `ComponentProps<typeof X>` breaks with TS2344
function rewriteFactoryComponentProps(
  program: NodePath<Program>,
  target: ILoweredFactory,
): void {
  const typeArgs = t.isTSTypeParameterInstantiation(target.typeParameters)
    ? target.typeParameters
    : undefined;
  if (target.hasTypeParams && !typeArgs?.params.length) return;
  const react = reactBindings(program, true);
  program.traverse({
    TSTypeReference(typePath) {
      if (!isReactComponentProps(typePath, react)) return;
      const [arg] = typePath.node.typeParameters?.params ?? [];
      if (!arg || !t.isTSTypeQuery(arg)) return;
      if (!t.isIdentifier(arg.exprName, { name: target.name })) return;
      const binding = typePath.scope.getBinding(target.name);
      if (binding && binding.scope !== program.scope) return;
      const factoryRef = t.tsTypeReference(
        t.identifier(target.calleeName),
        typeArgs ? t.cloneNode(typeArgs, true) : undefined,
      );
      typePath.replaceWith(
        t.tsTypeReference(
          t.identifier('NonNullable'),
          t.tsTypeParameterInstantiation([
            t.tsIndexedAccessType(
              factoryRef,
              t.tsLiteralType(t.stringLiteral(INPUTS_PROP)),
            ),
          ]),
        ),
      );
    },
  });
}

function lowerOneFactoryCall(
  stmt: NodePath<Statement>,
  ctx: ICallContext,
): void {
  const extracted = extractSingleCall(stmt);
  if (!extracted) return;
  const [declarator] = extracted.decl.declarations;
  if (!declarator || !t.isIdentifier(declarator.id)) return;
  const { init } = declarator;
  if (!t.isCallExpression(init) || !t.isIdentifier(init.callee)) return;
  const calleeName = init.callee.name;
  let factory = ctx.cache.get(calleeName);
  if (factory === undefined) {
    factory = resolveImportedFactory(
      ctx.program,
      calleeName,
      ctx.file,
      ctx.readFile,
    );
    ctx.cache.set(calleeName, factory);
  }
  if (factory === null) return;
  const name = declarator.id.name;
  const hasTypeCollision = typeDeclarationOf(ctx.program, name) !== undefined;
  const className = hasTypeCollision
    ? ctx.program.scope.generateUid(name)
    : name;
  const cls = factoryWrapperClass(
    { name, className, calleeLocal: calleeName },
    init,
    factory,
  );
  if (!cls) return;
  rewriteFactoryComponentProps(ctx.program, {
    name,
    calleeName,
    typeParameters: init.typeParameters,
    hasTypeParams: factory.hasTypeParams,
  });
  ctx.apis.add(ANGULAR_API.component);
  ctx.apis.add(ANGULAR_API.input);
  ctx.apis.add(ANGULAR_API.viewChild);
  ctx.program.scope.removeBinding(name);
  const shouldExport =
    extracted.isExported || hasDecoratorImport(ctx.program, name);
  const replacement = factoryReplacement(name, className, cls, {
    shouldExport,
    hasTypeCollision,
  });
  stmt.replaceWithMultiple(replacement);
}

export function portAngularFactoryCalls(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
  apis: Set<IAngularApi>,
): void {
  const ctx: ICallContext = { program, file, readFile, apis, cache: new Map() };
  for (const stmt of program.get('body')) lowerOneFactoryCall(stmt, ctx);
  program.scope.crawl();
}
