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
  REACT_API,
  containsJsx,
  isHeadless,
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
  hasComponentParam?: boolean;
  isLocal?: boolean;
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

// Поиск стрелочной фабрики отдельно, чтобы `exportedFactoryIn` разбирал только формы экспорта
function arrowFactoryIn(
  declaration: import('@babel/types').Node | null | undefined,
  exportedName: string,
  defaultName: string | null,
) {
  if (!t.isVariableDeclaration(declaration)) return null;
  for (const item of declaration.declarations) {
    if (!t.isIdentifier(item.id) || !t.isArrowFunctionExpression(item.init))
      continue;
    if (
      item.id.name === exportedName ||
      (exportedName === DEFAULT_EXPORT && item.id.name === defaultName)
    )
      return { name: item.id.name, fn: item.init };
  }
  return null;
}
function exportedFactoryIn(
  body: Statement[],
  exportedName: string,
): {
  name: string;
  fn: FunctionDeclaration | import('@babel/types').ArrowFunctionExpression;
} | null {
  const defaultExport = body.find(stmt => t.isExportDefaultDeclaration(stmt));
  const defaultName =
    t.isExportDefaultDeclaration(defaultExport) &&
    t.isIdentifier(defaultExport.declaration)
      ? defaultExport.declaration.name
      : null;
  for (const stmt of body) {
    const declaration =
      t.isExportNamedDeclaration(stmt) || t.isExportDefaultDeclaration(stmt)
        ? stmt.declaration
        : stmt;
    if (
      t.isFunctionDeclaration(declaration) &&
      declaration.id &&
      (declaration.id.name === exportedName ||
        (exportedName === DEFAULT_EXPORT &&
          declaration.id.name === defaultName) ||
        (exportedName === DEFAULT_EXPORT && t.isExportDefaultDeclaration(stmt)))
    )
      return { name: declaration.id.name, fn: declaration };
    const arrow = arrowFactoryIn(declaration, exportedName, defaultName);
    if (arrow) return arrow;
  }
  return null;
}

function factoryInfo(
  found: ReturnType<typeof exportedFactoryIn>,
  allowsHeadless = false,
): IFactoryInfo | null {
  if (!found || (!allowsHeadless && !containsJsx(found.fn.body))) return null;
  const { fn } = found;
  const paramNames = fn.params
    .map(paramNameOf)
    .filter((name): name is string => name !== null);
  if (paramNames.length === 0 || paramNames.length !== fn.params.length)
    return null;
  return {
    selector: pascalCase(found.name),
    paramNames,
    hasTypeParams:
      t.isTSTypeParameterDeclaration(fn.typeParameters) &&
      fn.typeParameters.params.length > 0,
  };
}
function isFactoryHeadless(
  found: ReturnType<typeof exportedFactoryIn>,
): boolean {
  if (!found || !t.isBlockStatement(found.fn.body)) return false;
  const statements = found.fn.body.body;
  const last = statements.at(-1);
  if (!t.isReturnStatement(last) || !t.isIdentifier(last.argument))
    return false;
  const name = last.argument.name;
  const declaration = statements
    .flatMap(stmt => (t.isVariableDeclaration(stmt) ? stmt.declarations : []))
    .find(item => t.isIdentifier(item.id, { name }));
  if (!declaration || !t.isCallExpression(declaration.init)) return false;
  const { callee, arguments: args } = declaration.init;
  let wrapper = '';
  if (t.isIdentifier(callee)) wrapper = callee.name;
  else if (t.isMemberExpression(callee) && t.isIdentifier(callee.property))
    wrapper = callee.property.name;
  const inner = args[0];
  return (
    (wrapper === REACT_API.memo || wrapper === REACT_API.forwardRef) &&
    (t.isArrowFunctionExpression(inner) || t.isFunctionExpression(inner)) &&
    isHeadless(inner)
  );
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
    const found = exportedFactoryIn(
      readFile(target).program.body,
      exportedName,
    );
    const isHeadlessImport = isFactoryHeadless(found);
    const info = factoryInfo(found, isHeadlessImport);
    if (info && isHeadlessImport && t.isImportSpecifier(spec)) {
      spec.imported = t.identifier(info.selector);
    }
    return info && isHeadlessImport
      ? { ...info, hasComponentParam: false }
      : info;
  }
  return null;
}

function resolveLocalFactory(
  program: NodePath<Program>,
  name: string,
  file: string,
  readFile: IReadFile,
): IFactoryInfo | null {
  const selector = pascalCase(name);
  const index = program.node.body.findIndex(
    stmt => t.isClassDeclaration(stmt) && stmt.id?.name === selector,
  );
  if (index < 0) return null;
  const declaration = program.node.body[index];
  if (!t.isClassDeclaration(declaration)) return null;
  const fields = declaration.body.body
    .filter(t.isClassProperty)
    .map(field => (t.isIdentifier(field.key) ? field.key.name : ''));
  const isHeadlessClass = fields.includes('injector');
  if (
    !isHeadlessClass &&
    (!fields.includes('projectedNodes') || fields.includes('innerNodes'))
  )
    return null;
  const info = factoryInfo(
    exportedFactoryIn(readFile(file).program.body, name),
    isHeadlessClass,
  );
  if (!info) return null;
  program.node.body[index] = t.exportNamedDeclaration(declaration);
  return { ...info, hasComponentParam: false, isLocal: true };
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
  const propsType =
    factory.hasComponentParam === false && !factory.hasTypeParams
      ? `${calleeLocal}['inputs']`
      : 'Record<string, unknown>';
  const fields = [`@Input() forwardedProps?: ${propsType};`];
  for (let i = 0; i < args.length; i++) {
    const fieldName =
      i === 0 && factory.hasComponentParam !== false
        ? 'component'
        : factory.paramNames[i];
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

function lowerDirectHeadless(
  stmt: NodePath<Statement>,
  ctx: ICallContext,
  {
    name,
    call,
    isExported,
  }: { name: string; call: CallExpression; isExported: boolean },
): boolean {
  if (!t.isIdentifier(call.callee)) return false;
  const callee = call.callee.name;
  const { program } = ctx;
  if (
    !program.node.body.some(
      step => t.isFunctionDeclaration(step) && step.id?.name === callee,
    )
  )
    return false;
  const source = ctx.readFile(ctx.file).program;
  const found = exportedFactoryIn(source.body, callee);
  if (!found || !t.isBlockStatement(found.fn.body)) return false;
  const body = found.fn.body;
  const last = body.body.at(-1);
  const inner = t.isReturnStatement(last) ? last.argument : null;
  if (!t.isArrowFunctionExpression(inner) || !isHeadless(inner)) return false;
  if (!call.arguments.every(t.isExpression)) return false;
  const args = call.arguments.map(arg => printCode(arg)).join(', ');
  const props = `Parameters<ReturnType<typeof ${callee}>>[0]`;
  const cls = parsedClass([
    '@Component({',
    `  selector: '${name}',`,
    '  standalone: true,',
    "  template: '',",
    '})',
    `class ${name} {`,
    `  private readonly props = signal<${props}>({} as ${props});`,
    `  @Input() set forwardedProps(value: ${props} | undefined) { if (value !== undefined) this.props.set(value); }`,
    '  private readonly injector = inject(Injector);',
    `  ngOnInit() { const props = new Proxy({} as ${props}, { get: (_target, key) => Reflect.get(this.props(), key), ownKeys: () => Reflect.ownKeys(this.props()), getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }) });`,
    `    runInInjectionContext(this.injector, () => ${callee}(${args})(props));`,
    '  }',
    '}',
  ]);
  for (const api of [
    ANGULAR_API.component,
    ANGULAR_API.input,
    ANGULAR_API.writableSignal,
    ANGULAR_API.inject,
    ANGULAR_API.injector,
    ANGULAR_API.runInInjectionContext,
  ])
    ctx.apis.add(api);
  ctx.program.scope.removeBinding(name);
  stmt.replaceWith(isExported ? t.exportNamedDeclaration(cls) : cls);
  return true;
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
  if (
    lowerDirectHeadless(stmt, ctx, {
      name: declarator.id.name,
      call: init,
      isExported: extracted.isExported,
    })
  )
    return;
  let factory = ctx.cache.get(calleeName);
  if (factory === undefined) {
    factory =
      resolveImportedFactory(ctx.program, calleeName, ctx.file, ctx.readFile) ??
      resolveLocalFactory(ctx.program, calleeName, ctx.file, ctx.readFile);
    ctx.cache.set(calleeName, factory);
  }
  if (factory === null) return;
  const name = declarator.id.name;
  const hasTypeCollision = typeDeclarationOf(ctx.program, name) !== undefined;
  const className = hasTypeCollision
    ? ctx.program.scope.generateUid(name)
    : name;
  const cls = factoryWrapperClass(
    {
      name,
      className,
      calleeLocal: factory.isLocal ? factory.selector : calleeName,
    },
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

function lowerConditionalFactoryCalls(ctx: ICallContext): void {
  ctx.program.traverse({
    AssignmentExpression(path) {
      const { left, right, operator } = path.node;
      if (operator !== '=' || !t.isIdentifier(left)) return;
      if (!t.isCallExpression(right) || !t.isIdentifier(right.callee)) return;
      if (
        !right.arguments.every(arg => {
          if (!t.isIdentifier(arg)) return false;
          const binding = ctx.program.scope.getBinding(arg.name);
          return (
            binding?.constant && path.scope.getBinding(arg.name) === binding
          );
        })
      )
        return;
      const callee = right.callee.name;
      const factory = resolveImportedFactory(
        ctx.program,
        callee,
        ctx.file,
        ctx.readFile,
      );
      if (!factory) return;
      const statement = path.getStatementParent();
      if (!statement) return;
      const top =
        statement.parentPath === ctx.program
          ? statement
          : statement.findParent(parent => parent.parentPath === ctx.program);
      if (!top?.isIfStatement()) return;
      const className = ctx.program.scope.generateUidIdentifier(
        `Conditional${left.name}`,
      ).name;
      const cls = factoryWrapperClass(
        { name: className, className, calleeLocal: callee },
        right,
        factory,
      );
      if (!cls) return;
      top.insertBefore(cls);
      path.get('right').replaceWith(t.identifier(className));
      ctx.apis.add(ANGULAR_API.component);
      ctx.apis.add(ANGULAR_API.input);
      ctx.apis.add(ANGULAR_API.viewChild);
    },
  });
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
  lowerConditionalFactoryCalls(ctx);
  program.scope.crawl();
}
