// One React component over a native view as a `PortedElement` class, its body as `setup`
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Expression,
  Function as IFunction,
  JSXElement,
  ReturnStatement,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, shorthandProperty } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { snapshotReads } from '../pair-reactivity.ts';
import { boundName, componentShape, propKey, propsTypeOf } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { PORT_RUNTIME, replaceReads, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { TAG_KIND, hasRefAttribute } from '../vue-sfc/template.ts';
import { typeHandlers } from '../vue-tsx/component.ts';
import type { ITsxComponentInput, ITsxPort } from '../vue-tsx/component.ts';
import { ANGULAR_TEMPLATE_NOTE, contentApis, contentClassLines, contentMarkup, contentOf, contentValues } from './content.ts';
import type { IContent } from './content.ts';
import { parsedClass } from './parsed-class.ts';
import { inputsOf } from './prop-names.ts';
import type { IPropMember } from './prop-names.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';

export const ANGULAR_REF_NOTE = 'a caller reaches the native view as `nativeElement` of the component';
const NATIVE_PROPS = 'nativeProps';
// The static of the copied base that fails a read of a required input nobody set
const REQUIRED_GUARD = 'required';
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const call = (name: string): Expression => t.callExpression(t.identifier(name), []);
const constant = (name: string, init: Expression): Statement =>
  t.variableDeclaration('const', [t.variableDeclarator(t.identifier(name), init)]);

function nativeRootOf(returned: NodePath<ReturnStatement>, input: ITsxComponentInput, props: IProps) {
  const element = returned.node.argument;
  if (!t.isJSXElement(element)) return refuse('component renders no single element');
  const tag = input.tagOf(element.openingElement.name);
  if (tag.kind !== TAG_KIND.native) return refuse('Angular renders only a native view yet');
  const isRefLost = props.refName !== null && !hasRefAttribute(element);
  if (isRefLost) refuse('a forwarded ref the native view does not take');
  const { name } = element.openingElement;
  const propsAlias = t.isJSXIdentifier(name) ? input.nativePropsOf(name.name) : null;
  if (propsAlias !== null) typeHandlers(element, propsAlias);
  return { element, viewName: tag.viewName, content: contentOf(element, { props, tagOf: input.tagOf }) };
}

type IPropSource = {
  fn: NodePath<IFunction>;
  props: IProps;
  // The name of the signal `setup` takes
  source: string;
  rules: IHookRules;
  required: ReadonlySet<string>;
};

// A destructured prop is a computed of its own, so what reads it reruns only when it changes
function propSignals({ fn, props, source, rules, required }: IPropSource) {
  const kept = props.kept.flatMap((each) => (t.isObjectProperty(each) ? [boundName(each)] : []));
  const keyOf = new Map(
    props.kept.flatMap((each) => (t.isObjectProperty(each) ? [[boundName(each), propKey(each)] as const] : [])),
  );
  const names = props.restName === null ? kept : [...kept, props.restName];
  if (names.length === 0) return { names, statements: [] };
  for (const name of names) replaceReads(fn.scope, name, () => call(name));
  const rest = props.restName === null ? [] : [t.restElement(t.identifier(props.restName))];
  const pattern = t.objectPattern([...props.kept, ...rest]);
  const split = t.blockStatement([
    t.variableDeclaration('const', [t.variableDeclarator(pattern, call(source))]),
    t.returnStatement(t.objectExpression(names.map((name) => shorthandProperty(name)))),
  ]);
  const derived = (body: Parameters<typeof t.arrowFunctionExpression>[1]): Expression =>
    rules.reactivity.derive(t.arrowFunctionExpression([], body));
  const bound = fn.scope.generateUid('bound');
  const guard = t.memberExpression(t.identifier(PORT_RUNTIME.portedElement), t.identifier(REQUIRED_GUARD));
  const each = names.map((name) => {
    const read = t.memberExpression(call(bound), t.identifier(name));
    const key = keyOf.get(name);
    if (key === undefined || !required.has(key)) return constant(name, derived(read));
    return constant(name, derived(t.callExpression(t.cloneNode(guard), [read, t.stringLiteral(key)])));
  });
  return { names, statements: [constant(bound, derived(split)), ...each] };
}

const isStateStart = (path: NodePath): boolean =>
  path.isCallExpression() && t.isIdentifier(path.node.callee, { name: PORT_RUNTIME.createState });

// `setup` runs once, so outside a callback only what starts a state may be read
function startReads(fn: NodePath<IFunction>, name: string): Map<NodePath, NodePath[]> {
  const byStart = new Map<NodePath, NodePath[]>();
  for (const reference of fn.scope.getBinding(name)?.referencePaths ?? []) {
    if (reference.getFunctionParent() !== fn) continue;
    const start = reference.findParent(isStateStart);
    // Every read is `name()` by now, so a name that is not the callee is no read to replace
    const read = reference.key === 'callee' ? reference.parentPath : null;
    if (!start || !read) return refuse(`${name} is read once in the body: no rule for a value derived there`);
    byStart.set(start, [...(byStart.get(start) ?? []), read]);
  }
  return byStart;
}

// A start that reads a signal twice takes it into a local, which TypeScript can narrow
function settleBodyReads(fn: NodePath<IFunction>, names: readonly string[]): void {
  fn.scope.crawl();
  for (const name of names) {
    for (const [start, reads] of startReads(fn, name)) {
      if (reads.length < 2) continue;
      const local = fn.scope.generateUid(name);
      for (const read of reads) read.replaceWith(t.identifier(local));
      const statement = start.getStatementParent() ?? refuse('a state started outside a statement');
      statement.insertBefore(constant(local, call(name)));
    }
  }
}

type ISetupParts = {
  input: ITsxComponentInput;
  shape: ReturnType<typeof componentShape>;
  element: JSXElement;
  content: IContent;
  propsType: TSType;
  inputs: IPropMember[];
};

// The body with its JSX turned into what the template and the providers read, as a `setup` function
function moduleSetup({ input, shape, element, content, propsType, inputs }: ISetupParts): Statement {
  const { props, body, returned } = shape;
  const { rules, fn } = input;
  const bag = t.objectExpression(renderProps(element, props.refName));
  const scope = [[NATIVE_PROPS, bag] as const, ...contentValues(content)].map(([name, value]) =>
    t.objectProperty(t.identifier(name), rules.reactivity.derive(t.arrowFunctionExpression([], value))),
  );
  returned.replaceWith(t.returnStatement(t.objectExpression(scope)));
  fn.scope.crawl();
  const source = fn.scope.generateUid('inputs');
  const required = new Set(inputs.filter((each) => each.isRequired).map((each) => each.name));
  const signals = propSignals({ fn, props, source, rules, required });
  const children = props.childrenName === null ? undefined : fn.scope.getBinding(props.childrenName);
  if (children?.referencePaths.length) refuse('children used outside the content of the view');
  const partial = t.tsTypeReference(t.identifier('Partial'), t.tsTypeParameterInstantiation([t.cloneNode(propsType)]));
  const param = t.identifier(source);
  param.typeAnnotation = t.tsTypeAnnotation(rules.reactivity.derivedType(partial));
  fn.node.params = [param];
  fn.scope.crawl();
  body.unshiftContainer('body', signals.statements);
  const reads = [...signals.names, ...rewriteComponentHooks(body, rules)];
  settleBodyReads(fn, reads);
  snapshotReads(fn, reads);
  return t.functionDeclaration(t.identifier(`setup${input.name}`), [param], body.node);
}

type IClassParts = { name: string; viewName: string; content: IContent; propsType: string; inputs: IPropMember[] };

function portedClass({ name, viewName, content, propsType, inputs }: IClassParts): ClassDeclaration {
  const markup = contentMarkup(content);
  const view = `<${viewName} [symbioteHostProps]="scope.${NATIVE_PROPS}()">${markup}</${viewName}>`;
  const extra = contentClassLines(name, content);
  return parsedClass([
    '@Component({',
    `  selector: '${name}',`,
    '  standalone: true,',
    `  imports: [${['SymbioteHostPropsDirective', ...extra.imports].join(', ')}],`,
    '  schemas: [NO_ERRORS_SCHEMA],',
    ...extra.decorator,
    `  template: '${view}',`,
    '})',
    `class ${name} extends PortedElement<${propsType}, ReturnType<typeof setup${name}>> {`,
    ...inputs.map(({ name: input, isRequired }) => {
      const member = IDENTIFIER.test(input) ? input : `'${input}'`;
      return `  @Input(${isRequired ? '{ required: true }' : ''}) ${member}?: (${propsType})['${input}'];`;
    }),
    ...extra.members,
    `  protected readonly setup = setup${name};`,
    '}',
  ]);
}

export function portAngularComponent(input: ITsxComponentInput, apis: Set<IAngularApi>): ITsxPort {
  const shape = componentShape(input.fn);
  const propsType = propsTypeOf(input.fn)?.typeAnnotation ?? refuse('no props type to list the inputs from');
  const inputs = inputsOf(propsType, input);
  const { element, viewName, content } = nativeRootOf(shape.returned, input, shape.props);
  const printedType = printCode(propsType);
  const setup = moduleSetup({ input, shape, element, content, propsType, inputs });
  const component = portedClass({ name: input.name, viewName, content, propsType: printedType, inputs });
  input.rules.runtime.add(PORT_RUNTIME.portedElement);
  const own = [ANGULAR_API.component, ANGULAR_API.input, ANGULAR_API.noErrorsSchema, ANGULAR_API.hostProps];
  for (const api of [...own, ...contentApis(content)]) apis.add(api);
  const refNotes = shape.props.refName === null ? [] : [ANGULAR_REF_NOTE];
  const notes = content.template === null ? refNotes : [...refNotes, ANGULAR_TEMPLATE_NOTE];
  return { component, helpers: [setup], notes };
}
