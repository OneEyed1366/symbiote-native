// A React class component is the function component of the same name, its methods a handle
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Expression,
  Identifier,
  ObjectPattern,
  Program,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { DEFAULT_PROPS, lowerMembers, readClass } from './class-members.ts';
import type { IClassParts } from './class-members.ts';
import { unpackThisProps } from './class-props.ts';
import type { IUnpacked } from './class-props.ts';
import { inlineDrawingMethods } from './class-render-methods.ts';
import { shorthandProperty } from './codegen.ts';
import { refuse } from './ledger.ts';
import { DISPLAY_NAME, NAMESPACE, PROPS } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';
import { isWrittenEarlier, restoreNamed } from './vue-sfc/whole-props.ts';

// What a target is handed to write out the component of a kept class
export type IKeptParts = {
  name: string;
  // The class that holds `render`, which the component makes an instance of
  element: string;
  // The inputs are listed from the props type, or come with the component of a base class
  propsType: TSType | undefined;
  base: { component: string; element: string } | undefined;
  // The type parameters of the class: a props type that names one lists no input for it
  open: string[];
  program: NodePath<Program>;
  file: string;
  readFile: IReadFile;
};

export type IKeptPort = (parts: IKeptParts) => ClassDeclaration;

const REACT_CLASS = { component: 'Component', pure: 'PureComponent' } as const;
export const COMPONENT_BASES: ReadonlySet<string> = new Set(
  Object.values(REACT_CLASS),
);

export function extendsReactComponent(
  base: Expression | null | undefined,
  react: IReactBindings,
): boolean {
  if (t.isIdentifier(base))
    return COMPONENT_BASES.has(react.get(base.name) ?? '');
  if (
    !t.isMemberExpression(base) ||
    !t.isIdentifier(base.object) ||
    !t.isIdentifier(base.property)
  ) {
    return false;
  }
  return (
    react.get(base.object.name) === NAMESPACE &&
    COMPONENT_BASES.has(base.property.name)
  );
}

type IPropsReads = { named: NodePath[]; whole: NodePath[] };

// `this.props.x` reads one prop, a bare `this.props` takes all; no other `this` is left by now
function thisPropsReads(declaration: NodePath<ClassDeclaration>): IPropsReads {
  const reads: IPropsReads = { named: [], whole: [] };
  declaration.traverse({
    ThisExpression(path) {
      const owner = path.parentPath;
      const property =
        owner.isMemberExpression() && !owner.node.computed
          ? owner.node.property
          : null;
      const name = t.isIdentifier(property) ? property.name : null;
      if (name !== PROPS) {
        const what = name === null ? 'this on its own' : `this.${name}`;
        refuse(`this other than this.props has no rule: ${what}`);
      }
      const access = owner.parentPath;
      const isNamed =
        access?.isMemberExpression() &&
        access.node.object === owner.node &&
        !access.node.computed &&
        t.isIdentifier(access.node.property);
      if (isNamed) reads.named.push(access);
      else reads.whole.push(owner);
    },
  });
  return reads;
}

type IFilled = {
  defaults: IClassParts['defaults'];
  asSpread: boolean;
} & IUnpacked;

const keyNameOf = (entry: ObjectPattern['properties'][number]): string =>
  t.isObjectProperty(entry) && t.isIdentifier(entry.key) ? entry.key.name : '';

// `this.props` of a class with defaults, or beside a `...rest`, is `{...props}` with the pattern's
// names written again after it: all of them, or after a rest only those it still holds
function handOn(wholes: NodePath[], pattern: ObjectPattern, filled: IFilled) {
  const { defaults, leftOut, restReads } = filled;
  const held = pattern.properties.filter(
    entry => !leftOut.includes(keyNameOf(entry)),
  );
  const groups = [
    {
      spreads: wholes.filter(each => restReads.has(each.node)),
      named: t.objectPattern(held),
    },
    {
      spreads: wholes.filter(each => !restReads.has(each.node)),
      named: pattern,
    },
  ];
  const isLost = groups.some(({ spreads, named }) => {
    const undefaulted = named.properties
      .map(keyNameOf)
      .filter(name => !defaults.has(name));
    return isWrittenEarlier(spreads, undefaulted);
  });
  const isSpelled =
    wholes.every(each => each.parentPath?.isJSXSpreadAttribute()) && !isLost;
  if (!isSpelled) {
    const rest = wholes[0].scope.generateUidIdentifier(PROPS);
    for (const { spreads, named } of groups) {
      for (const owner of spreads) {
        const properties = named.properties.flatMap(entry => {
          if (!t.isObjectProperty(entry)) return [];
          const value = t.isAssignmentPattern(entry.value)
            ? entry.value.left
            : entry.value;
          if (!t.isIdentifier(value)) return [];
          return [t.objectProperty(t.cloneNode(entry.key), t.cloneNode(value))];
        });
        owner.replaceWith(
          t.objectExpression([
            t.spreadElement(t.cloneNode(rest)),
            ...properties,
          ]),
        );
      }
    }
    pattern.properties.push(t.restElement(rest));
    return;
  }
  for (const owner of wholes) owner.replaceWith(t.identifier(PROPS));
  for (const { spreads, named } of groups)
    restoreNamed(spreads, named, { asSpread: filled.asSpread });
  pattern.properties.push(t.restElement(t.identifier(PROPS)));
}

// The name each prop is destructured to: its own, a fresh one where a read already sees that name
function localsOf(
  reads: IPropsReads,
  defaulted: string[],
): Map<string, string> {
  const uses = [...reads.whole, ...reads.named];
  const read = reads.named.flatMap(access =>
    access.isMemberExpression() && t.isIdentifier(access.node.property)
      ? [{ access, name: access.node.property.name }]
      : [],
  );
  const locals = new Map<string, string>();
  for (const name of [...defaulted, ...read.map(each => each.name)]) {
    if (locals.has(name)) continue;
    const isTaken = uses.some(use => use.scope.hasBinding(name));
    locals.set(
      name,
      isTaken ? uses[0].scope.generateUidIdentifier(name).name : name,
    );
  }
  for (const { access, name } of read)
    access.replaceWith(t.identifier(locals.get(name) ?? name));
  return locals;
}

function propsParam(
  reads: IPropsReads,
  typeName: Identifier['typeAnnotation'],
  filled: IFilled,
): ObjectPattern | Identifier | null {
  const { defaults, leftOut } = filled;
  const isHandedOn =
    reads.whole.length > 0 && (defaults.size > 0 || leftOut.length > 0);
  if (reads.whole.length > 0 && !isHandedOn) {
    // A read by name is `this.props` too, once the object is taken whole somewhere
    const named = reads.named.map(access => access.get('object'));
    for (const owner of [...reads.whole, ...named.flat()])
      owner.replaceWith(t.identifier(PROPS));
    const whole = t.identifier(PROPS);
    whole.typeAnnotation = typeName;
    return whole;
  }
  const locals = localsOf(
    reads,
    isHandedOn ? [...defaults.keys(), ...leftOut] : leftOut,
  );
  if (locals.size === 0) return null;
  const pattern = t.objectPattern(
    [...locals].map(([name, local]) => {
      const entry = shorthandProperty(name);
      entry.shorthand = local === name;
      const fallback = defaults.get(name);
      const bound = t.identifier(local);
      // `= undefined` changes nothing, and a type that requires the prop refuses it
      const isFilling =
        fallback && !t.isIdentifier(fallback, { name: 'undefined' });
      entry.value = isFilling ? t.assignmentPattern(bound, fallback) : bound;
      return entry;
    }),
  );
  if (isHandedOn) handOn(reads.whole, pattern, filled);
  pattern.typeAnnotation = typeName;
  return pattern;
}

type IStaticInput<T extends Expression = Expression> = {
  program: NodePath<Program>;
  owner: string;
  keyName: string;
  value: T;
  member: NodePath;
};

function hangIdentifierStatic({
  program,
  owner,
  keyName,
  value,
  member,
}: IStaticInput<Identifier>): void {
  const child = program.scope.getBinding(value.name)?.path;
  if (child?.isClassDeclaration())
    child.node.extra = { ...child.node.extra, staticChild: true };
  const target = t.memberExpression(t.identifier(owner), t.identifier(keyName));
  const assignment = t.assignmentExpression('=', target, value);
  program.pushContainer('body', t.expressionStatement(assignment));
  member.remove();
}

function lowerLiteralStatic({
  program,
  owner,
  keyName,
  value,
  member,
}: IStaticInput): void {
  const local = program.scope.generateUidIdentifier(`${owner}_${keyName}`);
  member.remove();
  program.pushContainer(
    'body',
    t.variableDeclaration('const', [t.variableDeclarator(local, value)]),
  );
  program.traverse({
    MemberExpression(path) {
      const { object, property, computed } = path.node;
      if (
        computed ||
        !t.isIdentifier(object, { name: owner }) ||
        !t.isIdentifier(property, { name: keyName })
      )
        return;
      path.replaceWith(t.identifier(local.name));
    },
  });
}

// Identifier statics hang as `Name.Key = value`; literal statics become a plain constant
function hangStatics(
  program: NodePath<Program>,
  owner: string,
  members: NodePath[],
): void {
  for (const member of members) {
    const { node } = member;
    if (!t.isClassProperty(node) || !node.static) continue;
    const { key, value } = node;
    if (!t.isIdentifier(key)) continue;
    if (key.name === DEFAULT_PROPS || key.name === DISPLAY_NAME) continue;
    if (t.isIdentifier(value))
      hangIdentifierStatic({
        program,
        owner,
        keyName: key.name,
        value,
        member,
      });
    else if (
      t.isStringLiteral(value) ||
      t.isNumericLiteral(value) ||
      t.isBooleanLiteral(value)
    )
      lowerLiteralStatic({ program, owner, keyName: key.name, value, member });
  }
}

// The two forms the rules read: `static Item = Row` as `Name.Item = Row`, and the default export
// apart from its class, which a `const` could not stand under
export function hoistClassStatics(
  program: NodePath<Program>,
  react: IReactBindings,
): void {
  for (const statement of program.get('body')) {
    const isDefault = statement.isExportDefaultDeclaration();
    const isExport = statement.isExportNamedDeclaration() || isDefault;
    const declaration = isExport ? statement.get('declaration') : statement;
    if (Array.isArray(declaration) || !declaration.isClassDeclaration())
      continue;
    const { id, superClass } = declaration.node;
    if (
      !id ||
      declaration.node.declare ||
      !extendsReactComponent(superClass, react)
    )
      continue;
    hangStatics(program, id.name, declaration.get('body').get('body'));
    if (isDefault) {
      const exported = t.exportDefaultDeclaration(t.cloneNode(id));
      statement.replaceWithMultiple([declaration.node, exported]);
    }
  }
}

function fallbackPropsParam(
  annotation: ReturnType<typeof t.tsTypeAnnotation> | null,
) {
  const param = t.identifier('_props');
  if (annotation !== null) param.typeAnnotation = annotation;
  return param;
}

// Keep the ref wrapper apart so the ordinary component remains a direct function
function classWithRef(
  id: Identifier,
  param: ObjectPattern | Identifier,
  body: ReturnType<typeof t.blockStatement>,
  ref: NonNullable<ReturnType<typeof lowerMembers>['ref']>,
): Statement {
  const wrapped = t.callExpression(t.identifier(ref.wrapper), [
    t.arrowFunctionExpression([param, t.identifier(ref.name)], body),
  ]);
  if (ref.type !== null) {
    const handleType = t.tsTypeReference(t.identifier(ref.type));
    wrapped.typeParameters = t.tsTypeParameterInstantiation([handleType]);
  }
  return t.variableDeclaration('const', [t.variableDeclarator(id, wrapped)]);
}

export function classAsFunction(
  declaration: NodePath<Statement>,
  react: Map<string, string>,
  asSpread = false,
): NodePath<Statement> {
  // A `declare class` draws nothing, it is retyped with the other types
  if (!declaration.isClassDeclaration() || declaration.node.declare)
    return declaration;
  if (!extendsReactComponent(declaration.node.superClass, react))
    return declaration;
  inlineDrawingMethods(declaration);
  const unpacked = unpackThisProps(declaration);
  const parts = readClass(declaration);
  const { statements, ref } = lowerMembers(declaration, parts, react);
  const [propsType] = declaration.node.superTypeParameters?.params ?? [];
  const annotation = t.isTSType(propsType)
    ? t.tsTypeAnnotation(propsType)
    : null;
  const filled = { defaults: parts.defaults, ...unpacked, asSpread };
  const param = propsParam(thisPropsReads(declaration), annotation, filled);
  const { render } = parts;
  const original = render.node.body;
  const body = t.blockStatement(
    [...statements, ...original.body],
    original.directives,
  );
  body.extra = original.extra;
  const { id, typeParameters } = declaration.node;
  if (id) declaration.scope.removeBinding(id.name);
  const fallback = fallbackPropsParam(annotation);
  if (ref === null || !id) {
    const own = param ?? (annotation === null ? null : fallback);
    const fn = t.functionDeclaration(id, own === null ? [] : [own], body);
    fn.extra = { ...fn.extra, fromReactClass: true };
    fn.returnType = render.node.returnType;
    fn.typeParameters = typeParameters;
    const [replaced] = declaration.replaceWith(fn);
    return replaced;
  }
  const [replaced] = declaration.replaceWith(
    classWithRef(id, param ?? fallback, body, ref),
  );
  return replaced;
}
